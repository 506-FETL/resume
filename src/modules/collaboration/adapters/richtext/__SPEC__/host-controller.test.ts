// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { encodeStateAsUpdate } from 'yjs'
import { DOMParser, DOMSerializer } from '@tiptap/pm/model'
import { toast } from 'sonner'
import { encodeBytesToBase64 } from '@/lib/data/base64'
import type { FormDataMap } from '@/modules/resume/contracts/fields'
import type { RichFieldMirrorUpdate } from '../../../contracts/rich-text'
import { createChannel } from '../../__SPEC__/realtime-channel'
import { buildFragmentKey } from '../document/fragment-key'
import {
  computeRichFieldHashes,
  fragmentToHtml,
  replaceFragmentFromHtml,
} from '../document/seed'
import { RichTextCollabSession } from '../document/yjs-doc'
import { SupabaseYjsProvider } from '../transport/supabase-yjs-provider'
import store from '../../../store/editor-session'
import { wire } from './wire'

const rpc = vi.hoisted(() => vi.fn())

vi.mock('@/lib/transport/supabase/client', () => ({ default: { rpc } }))
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }))

const baseline = {
  data: { revision: 'empty-base', state: null, field_hashes: {} },
  error: null,
}

const offline = {
  data: null,
  error: { message: 'Failed to fetch', code: '' },
  status: 0,
}

const workKey = buildFragmentKey('work_experience', 'items.0.workInfo', 'w')
const selfKey = 'self_evaluation.content'
const get = store.getState

const read = (s: RichTextCollabSession, key: string) =>
  fragmentToHtml(s.getFieldFragment(key), s.schema)

const write = (s: RichTextCollabSession, key: string, html: string) =>
  replaceFragmentFromHtml(s.getFieldFragment(key), html, s.schema)

function setup() {
  const hostRoom = createChannel()
  const guestRoom = createChannel()
  const guest = new RichTextCollabSession()

  const provider = new SupabaseYjsProvider(
    wire(guestRoom),
    guest.doc,
    guest.awareness,
  )

  const data = {
    work_experience: { items: [] },
    self_evaluation: { content: '<p>原文</p>' },
  } as unknown as FormDataMap

  const mirror = vi.fn((updates: RichFieldMirrorUpdate[]) => {
    for (const update of updates) {
      if (update.sectionKey === 'self_evaluation') {
        data.self_evaluation.content = update.html
        continue
      }

      const item = data.work_experience.items.find(
        (row) => row.entryId === update.entryId,
      )

      if (item) item.workInfo = update.html
    }
  })

  const readSeed = vi.fn(() => data)

  const start = (seed = true) =>
    get().start({
      inbox: wire(hostRoom),
      resumeId: 'cv',
      sessionId: 'invitation',
      role: 'host',
      userName: '房主',
      color: '#111',
      readSeed,
      onHostMirror: mirror,
      seed,
    })

  const attach = () => {
    hostRoom.send.mockImplementation((data) => guestRoom.emit(data.event, data))
    guestRoom.send.mockImplementation((data) => hostRoom.emit(data.event, data))
    provider.connect()
  }

  const connect = () => {
    attach()
    guestRoom.status()
    hostRoom.status()
  }

  function structure(html?: string) {
    const before = data.work_experience

    data.work_experience = {
      items: html === undefined ? [] : [{ entryId: 'w', workInfo: html }],
    } as FormDataMap['work_experience']

    get().syncExternalSection(
      'cv',
      'work_experience',
      before,
      data.work_experience,
    )
  }

  return {
    data,
    readSeed,
    mirror,
    start,
    connect,
    structure,
    guest,
    joinDuringReconnect() {
      hostRoom.presenceState.mockReturnValue({ self: [] })
      attach()
      hostRoom.status()
      guestRoom.status()

      return provider
    },
    freezeSnapshot(snapshot = guest) {
      rpc.mockResolvedValueOnce({
        data: {
          revision: 'persisted',
          state: encodeBytesToBase64(encodeStateAsUpdate(snapshot.doc)),
          field_hashes: computeRichFieldHashes(data),
        },
        error: null,
      })
    },
    async reconnect(elapsed = 50) {
      const joining = start(false)

      await vi.advanceTimersByTimeAsync(10)
      connect()
      await vi.advanceTimersByTimeAsync(elapsed)
      await joining
    },
    close() {
      provider.destroy()
      guest.destroy()
    },
  }
}

let room: ReturnType<typeof setup>

beforeEach(() => {
  vi.useFakeTimers()
  room = setup()

  rpc
    .mockReset()
    .mockImplementation(async (name: string) =>
      name === 'load_resume_yjs_state'
        ? baseline
        : { data: 'next', error: null },
    )
})

afterEach(() => {
  get().stop({ skipFlush: true })
  room.close()
  vi.clearAllMocks()
  vi.useRealTimers()
})

it.each(['', '<p>结构中的旧副本</p>'])(
  '新经历的正文先到，300ms 和持久化计时都过后仍能补镜像，初始 HTML 为 %s',
  async (html) => {
    await room.start()
    room.connect()
    rpc.mockClear()
    write(room.guest, workKey, '<p>先到的新正文</p>')
    await vi.advanceTimersByTimeAsync(1600)
    expect(room.mirror).not.toHaveBeenCalled()
    expect(rpc).not.toHaveBeenCalled()
    room.structure(html)
    await vi.advanceTimersByTimeAsync(300)
    expect(read(room.guest, workKey)).toBe('<p>先到的新正文</p>')

    expect(room.data.work_experience.items[0].workInfo).toBe(
      '<p>先到的新正文</p>',
    )

    expect(room.mirror).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1500)

    expect(rpc).toHaveBeenLastCalledWith(
      'save_resume_yjs_state',
      expect.objectContaining({
        p_field_hashes: computeRichFieldHashes(room.data),
      }),
    )
  },
)

it('同一协作会话写入和读取多个富文本字段使用同一份 Schema', () => {
  const parser = vi.spyOn(DOMParser, 'fromSchema')
  const serializer = vi.spyOn(DOMSerializer, 'fromSchema')

  try {
    write(room.guest, selfKey, '<p>自评</p>')
    write(room.guest, workKey, '<p><strong>经历</strong></p>')
    expect(read(room.guest, workKey)).toBe('<p><strong>经历</strong></p>')
    expect(parser.mock.calls[1][0]).toBe(parser.mock.calls[0][0])
    expect(serializer.mock.calls[0][0]).toBe(parser.mock.calls[0][0])
  } finally {
    parser.mockRestore()
    serializer.mockRestore()
  }
})

it('经历结构一直未到也会保存快照，后续编辑正常保存，迟到的结构仍可补镜像', async () => {
  await room.start()
  room.connect()
  rpc.mockClear()
  write(room.guest, workKey, '<p>先到的正文</p>')
  await vi.advanceTimersByTimeAsync(6000)
  expect(rpc).toHaveBeenCalledOnce()
  expect(room.data.work_experience.items).toEqual([])

  room.readSeed.mockClear()
  get().flushMirror()
  expect(room.readSeed).not.toHaveBeenCalled()

  write(get().session!, selfKey, '<p>正常修改</p>')
  await vi.advanceTimersByTimeAsync(1600)
  expect(room.data.self_evaluation.content).toBe('<p>正常修改</p>')
  expect(rpc).toHaveBeenCalledTimes(2)

  expect(rpc.mock.calls[1][1].p_field_hashes).toEqual(
    computeRichFieldHashes(room.data),
  )

  room.structure('<p>旧值</p>')
  await vi.advanceTimersByTimeAsync(0)
  expect(room.data.work_experience.items[0].workInfo).toBe('<p>先到的正文</p>')
})

it('前一条经历超时后，新条目仍有自己的结构等待时间', async () => {
  await room.start()
  room.connect()
  rpc.mockClear()

  const orphan = buildFragmentKey('work_experience', 'items.0.workInfo', 'old')

  write(room.guest, orphan, '<p>未收到结构</p>')
  await vi.advanceTimersByTimeAsync(6000)
  expect(rpc).toHaveBeenCalledOnce()
  write(room.guest, workKey, '<p>第二条经历</p>')
  await vi.advanceTimersByTimeAsync(4500)
  expect(rpc).toHaveBeenCalledOnce()
  room.structure('<p>旧副本</p>')
  await vi.advanceTimersByTimeAsync(1600)
  expect(room.data.work_experience.items[0].workInfo).toBe('<p>第二条经历</p>')
  expect(rpc).toHaveBeenCalledTimes(2)
})

it('关页时不等待缺失的经历结构，立即发送快照', async () => {
  await room.start()
  room.connect()

  const request = Object.assign(
    Promise.resolve({ data: 'saved', error: null }),
    {
      setHeader: vi.fn(),
    },
  )

  rpc.mockClear().mockReturnValueOnce(request)
  write(room.guest, workKey, '<p>等待中的正文</p>')
  window.dispatchEvent(new Event('pagehide'))
  expect(request.setHeader).toHaveBeenCalledWith('x-resume-keepalive', '1')
  await vi.advanceTimersByTimeAsync(6000)
  expect(rpc).toHaveBeenCalledOnce()
})

it('经历先删除，远端迟到的正文不会复活，重新添加同一条目仅接受新内容', async () => {
  await room.start()
  room.connect()
  room.structure('<p>原经历</p>')
  write(room.guest, workKey, '<p>待镜像</p>')
  room.structure()
  write(room.guest, workKey, '<p>迟到的修改</p>')
  await vi.advanceTimersByTimeAsync(400)
  expect(room.mirror).not.toHaveBeenCalled()
  expect(read(get().session!, workKey)).toBe('')
  room.structure('<p>重新添加</p>')
  await vi.advanceTimersByTimeAsync(1500)
  expect(read(room.guest, workKey)).toBe('<p>重新添加</p>')
  expect(room.mirror).not.toHaveBeenCalled()
})

it.each(['空快照', '旧快照'])(
  '房主重连时不以%s回应新访客，访客重试后拿到核对过的正文',
  async (snapshot) => {
    if (snapshot === '旧快照') {
      const prior = new RichTextCollabSession()

      write(prior, selfKey, room.data.self_evaluation.content)
      room.freezeSnapshot(prior)
      prior.destroy()
    }

    room.data.self_evaluation.content = '<p>重连后的正文</p>'

    const reconnecting = room.start(false)

    await vi.advanceTimersByTimeAsync(0)

    const guest = room.joinDuringReconnect()

    expect(get().ready).toBe(false)
    expect(guest.hasHandshake()).toBe(false)

    const joining = guest.waitForInitialSync(3000, 1500, true)

    await reconnecting
    expect(get().ready).toBe(true)
    await vi.advanceTimersByTimeAsync(1500)
    await joining
    expect(guest.hasHandshake()).toBe(true)
    expect(read(room.guest, selfKey)).toBe('<p>重连后的正文</p>')
  },
)

it('房主重连收到相同向量的确认后，将本地核对后的变化广播给在线访客', async () => {
  write(room.guest, selfKey, room.data.self_evaluation.content)

  room.freezeSnapshot()

  room.data.self_evaluation.content = '<p>本地新内容</p>'

  await room.reconnect()
  expect(get().provider?.hasHandshake()).toBe(true)
  expect(get().provider?.hasReceivedRemoteSync()).toBe(false)
  expect(read(get().session!, selfKey)).toBe('<p>本地新内容</p>')
  expect(read(room.guest, selfKey)).toBe('<p>本地新内容</p>')
})

it('重连时访客只改了新经历，房主在别处改的自评仍会同步给访客', async () => {
  write(room.guest, selfKey, room.data.self_evaluation.content)

  room.freezeSnapshot()

  room.data.self_evaluation.content = '<p>房主的新自评</p>'
  write(room.guest, workKey, '<p>访客的经历</p>')

  await room.reconnect()
  expect(get().provider?.hasReceivedRemoteSync()).toBe(true)
  room.structure('<p>旧的经历</p>')
  await vi.advanceTimersByTimeAsync(300)
  expect(room.data.self_evaluation.content).toBe('<p>房主的新自评</p>')
  expect(read(room.guest, selfKey)).toBe('<p>房主的新自评</p>')

  expect(room.data.work_experience.items[0].workInfo).toBe('<p>访客的经历</p>')
})

it('无持久化行时重连，先接收访客增量，待条目结构到达后用原始令牌首次保存', async () => {
  write(room.guest, workKey, '<p>访客新增</p>')

  await room.reconnect(1600)
  expect(rpc).toHaveBeenCalledTimes(1)
  room.structure('')
  await vi.advanceTimersByTimeAsync(1600)
  expect(room.data.work_experience.items[0].workInfo).toBe('<p>访客新增</p>')

  expect(rpc).toHaveBeenLastCalledWith(
    'save_resume_yjs_state',
    expect.objectContaining({
      p_expected_revision: 'empty-base',
      p_field_hashes: computeRichFieldHashes(room.data),
    }),
  )

  write(room.guest, workKey, '<p>访客再编辑</p>')
  await vi.advanceTimersByTimeAsync(1600)
  expect(rpc.mock.calls.at(-1)![1].p_expected_revision).toBe('next')
})

it('重连时识别断线期间已删除的旧经历，访客迟到的编辑不能复活或阻塞后续保存', async () => {
  room.structure('<p>原经历</p>')
  write(room.guest, workKey, '<p>原经历</p>')

  room.freezeSnapshot()

  room.structure()
  write(room.guest, workKey, '<p>离线修改</p>')

  await room.reconnect()
  expect(read(room.guest, workKey)).toBe('')
  write(room.guest, workKey, '<p>又一次迟到</p>')
  write(get().session!, selfKey, '<p>其他字段继续编辑</p>')
  await vi.advanceTimersByTimeAsync(1600)
  expect(read(get().session!, workKey)).toBe('')
  expect(room.data.work_experience.items).toEqual([])
  expect(room.data.self_evaluation.content).toBe('<p>其他字段继续编辑</p>')

  expect(rpc).toHaveBeenLastCalledWith(
    'save_resume_yjs_state',
    expect.objectContaining({
      p_expected_revision: 'next',
      p_field_hashes: computeRichFieldHashes(room.data),
    }),
  )
})

it('从空快照接续时网络抖动有界重试，只沿用同一基线，成功后串联新修订', async () => {
  rpc
    .mockResolvedValueOnce(baseline)
    .mockResolvedValueOnce(offline)
    .mockResolvedValueOnce({ data: 'confirmed', error: null })

  const start = room.start()
  const result = expect(start).resolves.toBeUndefined()

  await vi.advanceTimersByTimeAsync(5000)
  await result

  expect(
    rpc.mock.calls.slice(1).map(([, args]) => args.p_expected_revision),
  ).toEqual(['empty-base', 'empty-base'])

  write(get().session!, selfKey, '<p>修改</p>')
  await vi.advanceTimersByTimeAsync(1600)
  expect(rpc.mock.calls.at(-1)![1].p_expected_revision).toBe('confirmed')
})

it('服务端明确返回 SQL 错误时，即使 HTTP 状态为 500 也不重试', async () => {
  rpc.mockResolvedValueOnce({
    data: null,
    error: { code: 'XX000' },
    status: 500,
  })

  const failed = expect(room.start()).rejects.toThrow('读取失败')

  await vi.advanceTimersByTimeAsync(3000)
  await failed
  expect(rpc).toHaveBeenCalledOnce()
})

it('连续断网只补两次，恢复前丢弃队列后不继续发送', async () => {
  await room.start()
  rpc.mockClear().mockResolvedValue(offline)
  write(get().session!, selfKey, '<p>修改</p>')
  await vi.advanceTimersByTimeAsync(20000)
  expect(rpc).toHaveBeenCalledTimes(3)
  expect(toast.error).toHaveBeenCalledOnce()
  write(get().session!, selfKey, '<p>第二次</p>')
  await vi.advanceTimersByTimeAsync(1510)
  get().stop({ skipFlush: true })
  await vi.advanceTimersByTimeAsync(10000)
  expect(rpc).toHaveBeenCalledTimes(4)
})

it('真实修订冲突后不接受其它标签的修订号，停止此会话的后续快照写入', async () => {
  await room.start()

  rpc
    .mockClear()
    .mockResolvedValue({ data: null, error: { code: '40001' }, status: 409 })

  write(get().session!, selfKey, '<p>首次编辑</p>')
  await vi.advanceTimersByTimeAsync(10000)
  write(get().session!, selfKey, '<p>再次编辑</p>')
  await vi.advanceTimersByTimeAsync(10000)
  get().stop()
  expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('已更新'))
  expect(rpc).toHaveBeenCalledOnce()
})
