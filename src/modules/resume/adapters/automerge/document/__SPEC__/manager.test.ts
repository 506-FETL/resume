import { CollaborationSessionManager } from '@/modules/collaboration/adapters/automerge/session-manager'
import { next as Automerge } from '@automerge/automerge'
import { Repo } from '@automerge/automerge-repo'
import { it, expect, vi, afterEach, beforeEach } from 'vitest'
import {
  db,
  result,
  reject,
} from '@/lib/transport/supabase/__SPEC__/query-client'
import { DocumentManager } from '../manager'
import { loadDocumentManager } from '../../../../public/document-loader'
import { AutomergeDocumentPersistence } from '../persistence'
import { decodeDocumentData, encodeBytesToBase64 } from '../../shared/utils'
import { setLeaf } from '@/modules/resume/application/document/set-leaf'

const { repo } = vi.hoisted(() => ({ repo: vi.fn() }))

vi.mock('../../repo/repo-instance', () => ({ getAutomergeRepo: repo }))

vi.mock(
  '../../../../../collaboration/adapters/automerge/supabase-network-adapter',
  () => ({
    SupabaseNetworkAdapter: class {
      disconnect = vi.fn()
      isReady = () => true
      getChannelName = () => 'channel'
      setCallbacks = vi.fn()
      setLocalDocumentId = vi.fn()
      broadcastControlMessage = vi.fn()
    },
  }),
)

const binding = {
  source: 'official' as const,
  templateId: 'classic',
  templateVersion: 2,
}

const resolveBinding = async () => binding

const record = {
  resume_id: 'cv',
  updated_at: '2026-01-01T00:00:00Z',
  display_name: '简历',
  description: null,
  type: 'default',
}

let repository: Repo
let manager: DocumentManager

beforeEach(() => {
  repository = new Repo({ network: [] })
  repo.mockReturnValue(repository)
  manager = new DocumentManager('cv', 'owner', { resolveBinding })
})

afterEach(async () => {
  manager.destroy()
  await repository.shutdown()
})

it('首次打开获取模板和正文，保存基准只在确认后前移，监听器错误互不影响', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})

  const start = vi.fn(),
    end = vi.fn(),
    ready = vi.fn()

  manager.onSaveStart(() => {
    throw new Error('listener')
  })

  manager.onSaveResult(() => {
    throw new Error('listener')
  })

  const stopStart = manager.onSaveStart(start)
  const stopEnd = manager.onSaveResult(end)

  result(null)
  result({ template_binding: binding, basics: { name: '原始' } })
  result(record)

  const handle = await manager.initialize(undefined, ready)

  expect(ready).toHaveBeenCalledWith(binding)
  expect(await manager.initialize()).toBe(handle)
  expect(manager.getHandle()).toBe(handle)
  expect(manager.getDocumentId()).toBe(handle.documentId)
  expect(manager.getDocumentUrl()).toBe(handle.url)
  expect(end).toHaveBeenCalledWith({ success: true })

  const initial = db.rpc.mock.calls[1][1]

  expect(initial.p_expected_heads).toBeNull()

  const clone = manager.cloneDocument(handle.doc())

  manager.change((doc) =>
    manager.applyWriteOps(doc, [
      { kind: 'setLeaf', path: ['basics', 'name'], value: '更新' },
    ]),
  )

  expect(clone.basics.name).toBe('原始')
  expect(manager.getDoc()?._metadata.version).toBe(2)

  const write = { config: { basics: { name: '更新' } } }

  reject('stale', { code: '40001' })

  await expect(manager.saveToSupabase(handle, write)).rejects.toThrow(
    '其他位置更新',
  )

  expect(end).toHaveBeenLastCalledWith({
    success: false,
    error: expect.any(Error),
  })

  result(record)
  await manager.saveToSupabase(handle, write)

  expect(db.rpc.mock.calls[3][1].p_expected_heads).toEqual(
    initial.p_document.heads,
  )

  stopStart()
  stopEnd()
  result(record)
  await manager.saveToSupabase(handle, write)

  expect(db.rpc.mock.calls[4][1].p_expected_heads).toEqual(
    Automerge.getHeads(handle.doc()),
  )

  expect(start).toHaveBeenCalledTimes(3)
  expect(end).toHaveBeenCalledTimes(3)
})

it('已保存文档缺少模板时只查模板引用并持久化，绑定在下次打开时复用', async () => {
  const first = Automerge.from({ basics: { name: '已有' } })
  const snapshot = { document_data: Automerge.save(first) }

  result({ template_binding: binding })
  result(record)

  const ready = vi.fn()
  const handle = await manager.initialize(snapshot, ready)

  expect(db.select).toHaveBeenCalledExactlyOnceWith('template_binding')
  expect(handle.doc().templateBinding).toEqual(binding)
  expect(ready).toHaveBeenCalledWith(binding)

  const second = new DocumentManager('cv', 'owner', { resolveBinding })

  await second.initialize({ document_data: Automerge.save(handle.doc()) })
  expect(db.rpc).toHaveBeenCalledOnce()
  second.destroy()
})

it('访客通过授权快照加载同一文档，拒绝保存、错误身份及空内容', async () => {
  result(record)

  const own = await manager.initialize(null, undefined, {
    templateBinding: binding,
  })

  const source = {
    kind: 'collaboration' as const,
    documentUrl: own.url,
    documentData: encodeBytesToBase64(Automerge.save(own.doc())),
    sessionId: 's',
  }

  const guest = new DocumentManager('cv', 'guest', { source, resolveBinding })
  const ready = vi.fn()
  const handle = await guest.initialize(undefined, ready)

  expect(guest.canPersist()).toBe(false)
  expect(ready).toHaveBeenCalledWith(binding)

  await expect(guest.saveToSupabase(handle, { config: {} })).rejects.toThrow(
    '不可保存',
  )

  guest.destroy()

  for (const [id, data] of [
    ['other', source.documentData],
    ['cv', ''],
  ]) {
    const wrong = new DocumentManager(id, 'guest', {
      resolveBinding,
      source: { ...source, documentData: data },
    })

    await expect(wrong.initialize()).rejects.toMatchObject({
      code: 'collaboration_document_invalid',
    })

    wrong.destroy()
  }

  expect(db.rpc).toHaveBeenCalledOnce()
})

it('同会话重新激活后旧连接的清理不能断开新连接，销毁后不可广播', async () => {
  const add = vi
    .spyOn(repository.networkSubsystem, 'addNetworkAdapter')
    .mockImplementation(() => {})

  const remove = vi
    .spyOn(repository.networkSubsystem, 'removeNetworkAdapter')
    .mockImplementation(() => {})

  await expect(
    manager.enableCollaboration('s', {}, CollaborationSessionManager),
  ).rejects.toThrow('未初始化')

  await expect(manager.broadcastCollaborationEvent('ping')).rejects.toThrow(
    '尚未建立',
  )

  result(record)
  await manager.initialize(null, undefined, { templateBinding: binding })

  await expect(manager.broadcastCollaborationEvent('ping')).rejects.toThrow(
    '尚未建立',
  )

  const old = await manager.enableCollaboration(
    's',
    {},
    CollaborationSessionManager,
  )

  const active = await manager.enableCollaboration(
    's',
    {},
    CollaborationSessionManager,
  )

  expect(add).toHaveBeenCalledOnce()
  expect(active.adapter).toBe(old.adapter)
  expect(manager.getCollaborationSessionId()).toBe('s')
  expect(manager.getCollaborationChannelName()).toBe('channel')
  expect(manager.disableCollaboration(old.activationId)).toBe(false)
  await manager.broadcastCollaborationEvent('ping')

  expect(active.adapter.broadcastControlMessage).toHaveBeenCalledWith(
    'ping',
    {},
  )

  expect(manager.disableCollaboration(active.activationId)).toBe(true)
  expect(remove).toHaveBeenCalledOnce()
  manager.destroy()
  expect(manager.getDoc()).toBeNull()
})

it('无记录、出错、空字节和损坏文档分别处理，不覆盖已有内容', async () => {
  const persistence = new AutomergeDocumentPersistence(
    'cv',
    'owner',
    {
      kind: 'owner',
    },
    resolveBinding,
  )

  result(undefined)
  await expect(manager.readPersistedSnapshot()).rejects.toThrow('明确结果')
  reject('offline')
  await expect(manager.readPersistedSnapshot()).rejects.toThrow('文档失败')

  expect(
    await persistence.loadPersistedHandle(repository, { document_data: null }),
  ).toBeNull()

  await expect(manager.initialize({ document_data: [] })).rejects.toThrow(
    '解码失败',
  )

  await expect(
    manager.initialize({ document_data: [1, 2, 3] }),
  ).rejects.toThrow('导入失败')

  result(null)
  await expect(manager.initialize(null)).rejects.toThrow('配置不存在')
  reject('error')
  await expect(manager.initialize(null)).rejects.toThrow('配置失败')
  expect(db.insert).not.toHaveBeenCalled()
})

it('同时加载共享同一模块，按真实文档标记区分旧版字节、十六进制和双层编码', async () => {
  const first = loadDocumentManager()

  expect(loadDocumentManager()).toBe(first)
  expect((await first).DocumentManager).toBe(DocumentManager)

  const bytes = new Uint8Array([133, 111, 74, 131])
  const base64 = encodeBytesToBase64(bytes)
  const encoded = new TextEncoder().encode(base64)

  for (const value of [
    bytes.buffer,
    base64,
    Array.from(bytes),
    encoded,
    '\\x856f4a83',
  ])
    expect(decodeDocumentData(value)).toEqual(bytes)

  for (const value of [null, '\\x', '\\xabz0', '\\x3'])
    expect(decodeDocumentData(value)).toBeNull()

  for (const value of ['text', '____'])
    expect(decodeDocumentData(new TextEncoder().encode(value))).toEqual(
      new TextEncoder().encode(value),
    )

  const target = {}

  setLeaf(target, ['entries', '0', 'name'], '文段')
  expect(target).toEqual({ entries: [{ name: '文段' }] })
})

it('生成中不落盘空白编辑文档，完成后以最新正文和真实修订建档', async () => {
  const row = {
    template_binding: binding,
    derived_status: 'generating',
    updated_at: 'r1',
    self_evaluation: { content: '旧' },
  }

  result(row)
  await expect(manager.initialize(null)).rejects.toThrow('正在生成')
  expect(db.rpc).not.toHaveBeenCalled()

  result({
    ...row,
    derived_status: 'ready',
    updated_at: 'r2',
    self_evaluation: { content: '新' },
  })

  result(record)

  const handle = await manager.initialize(null)

  expect(handle.doc()?.self_evaluation?.content).toBe('新')

  expect(db.rpc).toHaveBeenCalledWith(
    'save_resume_document',
    expect.objectContaining({ p_expected_updated_at: 'r2' }),
  )
})
