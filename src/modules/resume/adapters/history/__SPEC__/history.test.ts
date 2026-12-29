import { it, expect, vi, afterEach } from 'vitest'
import {
  db,
  result,
  notify,
  resolveRequest,
  reject,
  user,
} from '../../../../../lib/transport/supabase/__SPEC__/query-client'
import { listHistoryVersionPage } from '../queries/timeline'
import * as mutations from '../mutations'
import * as versions from '../queries/versions'
import { deletionTarget, versionRow } from './fixtures'
import { acknowledgeResumeRestores, inspectResumeRestore } from '../restore'

afterEach(() => {
  vi.unstubAllGlobals()
})

const id = crypto.randomUUID()
const version = { id: 7, snapshot: { text: '归档' } }

const original = versionRow(id)
const deletion = deletionTarget(id)

function respond(replayed: boolean) {
  resolveRequest.mockImplementationOnce(() => {
    const { p_operation, p_kind, p_command } = db.rpc.mock.calls.at(-1)![1]

    return {
      data: {
        resume_id: id,
        kind: p_kind,
        operation_id: p_operation,
        replayed,
        active_id: p_kind === 'quick' ? 8 : null,
        version: {
          ...original,
          source_type: p_kind === 'quick' ? 'manual' : p_kind,
          projection_reference_date:
            p_command.projection_reference_date ??
            original.projection_reference_date,
        },
      },
    }
  })
}

it('快捷保存在一次事务中冻结活动版本，丢响应后重试同一操作号', async () => {
  result(0)

  await expect(
    mutations.createNextResumeVersion(id, '  归档  '),
  ).rejects.toThrow('未能确认')

  expect(notify).not.toHaveBeenCalled()
  respond(true)

  expect(await mutations.createNextResumeVersion(id, '归档')).toEqual({
    versionId: 8,
    replayed: true,
  })

  expect(db.from).not.toHaveBeenCalled()
  expect(db.rpc.mock.calls[0]).toEqual(db.rpc.mock.calls[1])

  expect(db.rpc).toHaveBeenCalledWith('save_resume_version_once', {
    p_owner: 'owner',
    p_operation: expect.any(String),
    p_resume_id: id,
    p_kind: 'quick',
    p_command: {
      version_name: '归档',
    },
  })

  respond(false)
  await mutations.createNextResumeVersion(id, '归档')

  expect(db.rpc.mock.calls[2][1].p_operation).not.toBe(
    db.rpc.mock.calls[0][1].p_operation,
  )
})

it.each(['23505', 'PS409'])(
  '快捷保存遇到 %s 明确冲突后重试采用新操作号',
  async (code) => {
    reject('操作号冲突', { code })

    await expect(
      mutations.createNextResumeVersion(id, '冲突版本'),
    ).rejects.toThrow('刷新')

    respond(false)
    await mutations.createNextResumeVersion(id, '冲突版本')

    expect(db.rpc.mock.calls[1][1].p_operation).not.toBe(
      db.rpc.mock.calls[0][1].p_operation,
    )
  },
)

it.each(['manual', 'ai_optimize'] as const)(
  '保存 %s 只提交正文摘要和修订用于去重，不保留浏览器操作日志',
  async (source_type) => {
    const save = (name = '初稿') =>
      mutations.createResumeHistoryVersion({
        resume_id: id,
        source_type,
        version_name: name,
        snapshot: version.snapshot,
        base_updated_at: original.updated_at,
      })

    reject('断网')
    await expect(save()).rejects.toThrow('未能确认')
    reject('断网')
    await expect(save('终稿')).rejects.toThrow('未能确认')

    expect(db.rpc.mock.calls[0][1].p_operation).toBeNull()
    expect(db.rpc.mock.calls[1][1].p_command.version_name).toBe('终稿')

    respond(true)

    const saved = await save()

    expect(saved.replayed).toBe(true)
    expect(saved.snapshot).toBe(version.snapshot)
    expect(db.rpc.mock.calls[0]).toEqual(db.rpc.mock.calls[2])
    expect(db.insert).not.toHaveBeenCalled()
    respond(false)
    await save()

    expect(db.rpc.mock.calls[3][1].p_operation).toBeNull()
    expect(db.from).not.toHaveBeenCalled()
  },
)

it('恢复按原操作、版本修订及备份意图核对，不把未知响应当作未提交', async () => {
  const input = {
    ownerId: 'owner',
    resumeId: id,
    operationId: crypto.randomUUID(),
    targetVersion: original,
    currentUpdatedAt: null,
    strategy: 'without_backup' as const,
  }

  result(false)
  expect(await inspectResumeRestore(input)).toBeNull()

  expect(db.rpc).toHaveBeenCalledWith('inspect_resume_restore', {
    p_owner: 'owner',
    p_resume_id: id,
    p_operation: input.operationId,
    p_target_id: 7,
    p_target_no: 3,
    p_target_revision: original.updated_at,
    p_expected_revision: null,
    p_with_backup: false,
  })

  result('false')

  expect(await inspectResumeRestore(input)).toMatchObject({
    status: 'unconfirmed',
  })

  reject('更新冲突', { code: 'PS409' })

  expect(await inspectResumeRestore(input)).toMatchObject({
    status: 'rejected',
    reason: 'conflict',
  })

  result(true)
  expect(await inspectResumeRestore(input)).toEqual({ status: 'replayed' })
})

it('缺失恢复查询或返回不完整回执均不视为空列表，重新读取后只确认指定操作', async () => {
  const receipt = {
    operation_id: crypto.randomUUID(),
    target_no: 3,
    restored_id: 8,
    still_current: true,
    version_exists: true,
  }

  const page = { items: [], total: 0, latest: null }

  const read = () =>
    listHistoryVersionPage(
      id,
      { keyword: '', sort: 'newest', milestoneOnly: false, source: 'all' },
      0,
    )

  reject('未找到时间线查询', { code: 'PGRST202' })
  await expect(read()).rejects.toMatchObject({ code: 'PGRST202' })
  result({ ...page, pending: [{ ...receipt, still_current: null }] })
  await expect(read()).resolves.toMatchObject({ pending: null })
  await acknowledgeResumeRestores('owner', id, [])
  result({ ...page, pending: [receipt] })

  const { pending } = await read()

  expect(pending).toEqual([receipt])

  expect(db.rpc.mock.calls.map(([name]) => name)).toEqual(
    Array(3).fill('list_history_version_page'),
  )

  result(null)

  await acknowledgeResumeRestores(
    'owner',
    id,
    pending!.map((row) => row.operation_id),
  )

  expect(db.rpc).toHaveBeenLastCalledWith('acknowledge_resume_restores', {
    p_resume_id: id,
    p_operations: [receipt.operation_id],
  })
})

it('元数据只更新变化字段，按原修订和评论确认删除并广播', async () => {
  result({ ...original, version_name: '更新' })

  await mutations.updateResumeHistoryVersion(id, original, {
    version_name: '更新',
  })

  expect(db.rpc).toHaveBeenCalledWith('edit_resume_version_metadata', {
    p_resume_id: id,
    p_version_id: 7,
    p_original: { version_name: null },
    p_changes: { version_name: '更新' },
  })

  const send = vi.fn(),
    close = vi.fn()

  vi.stubGlobal(
    'BroadcastChannel',
    class {
      postMessage = send
      close = close
    },
  )

  result(7)
  await mutations.deleteResumeHistoryVersion(deletion)

  expect(db.rpc).toHaveBeenLastCalledWith('delete_confirmed_history_version', {
    p_owner: 'owner',
    p_resume_id: id,
    p_version_id: 7,
    p_revision: original.updated_at,
    p_events: [],
  })

  expect(send).toHaveBeenCalledWith({
    type: 'history-version-deleted',
    historyVersionId: 7,
  })

  expect(close).toHaveBeenCalledOnce()
})

it('版本信息已变化或回执指向另一版本时不接受保存结果', async () => {
  const save = () =>
    mutations.updateResumeHistoryVersion(id, original, {
      version_name: '新名称',
    })

  reject('版本已更新', { code: 'PS409' })
  await expect(save()).rejects.toThrow('版本信息已变化')
  result({ ...original, id: 8 })
  await expect(save()).rejects.toThrow('未能确认版本信息已保存')
  expect(original.version_name).toBeNull()
})

it('删除预检用原始标签和所见字段核对，确认提交时带回原评论修订', async () => {
  const owner = crypto.randomUUID()
  const event = crypto.randomUUID()
  const target = { ...deletion, ownerId: owner, events: [[event, 3]] }

  db.auth.getSession.mockResolvedValue(user(owner))
  result(target)

  const confirmed = await mutations.prepareHistoryVersionDeletion(original.id, {
    ...original,
    tags: ['研发'],
    storedTags: [' 研发 '],
  })

  expect(db.rpc).toHaveBeenCalledWith('prepare_history_version_deletion', {
    p_version_id: original.id,
    p_seen: expect.objectContaining({
      version_no: original.version_no,
      version_name: null,
      tags: [' 研发 '],
    }),
  })

  expect(confirmed).toEqual(target)
  reject('评论变更', { code: 'PS409' })

  await expect(mutations.deleteResumeHistoryVersion(confirmed)).rejects.toThrow(
    '评论已变化',
  )

  expect(db.rpc).toHaveBeenLastCalledWith('delete_confirmed_history_version', {
    p_owner: owner,
    p_resume_id: id,
    p_version_id: original.id,
    p_revision: original.updated_at,
    p_events: [[event, 3]],
  })

  expect(notify).not.toHaveBeenCalled()
})

it.each([
  ['PS412', '仍被分享引用'],
  ['23503', '仍被分享引用'],
  ['42501', '当前账号不可访问'],
  ['P0002', '版本已删除'],
  ['unexpected', '暂时无法核对版本'],
])('版本删除预检失败 %s 时给出明确原因且不删除', async (code, message) => {
  reject('内部详情', { code })

  await expect(
    mutations.prepareHistoryVersionDeletion(original.id),
  ).rejects.toThrow(message)

  expect(db.rpc).toHaveBeenCalledExactlyOnceWith(
    'prepare_history_version_deletion',
    {
      p_version_id: original.id,
      p_seen: null,
    },
  )
})

it('预检拒绝未登录、错账号、错版本与无效的评论信息', async () => {
  db.auth.getSession.mockResolvedValueOnce({ data: { session: null } })

  const prepare = () => mutations.prepareHistoryVersionDeletion(original.id)

  await expect(prepare()).rejects.toThrow('用户未登录')
  expect(db.rpc).not.toHaveBeenCalled()

  const ownerId = crypto.randomUUID()

  db.auth.getSession.mockResolvedValue(user(ownerId))

  for (const mismatch of [
    { ownerId: crypto.randomUUID() },
    { versionId: 8 },
    { events: [[crypto.randomUUID(), -1]] },
  ]) {
    result({ ...deletion, ownerId, ...mismatch })
    await expect(prepare()).rejects.toThrow('未能核对待删除的版本')
  }
})

it('删除前已换号不提交，提交后换号或回执错位均不广播成功', async () => {
  const remove = () => mutations.deleteResumeHistoryVersion(deletion)

  db.auth.getSession.mockResolvedValueOnce(user('other'))
  await expect(remove()).rejects.toThrow('账号已切换')
  expect(db.rpc).not.toHaveBeenCalled()

  result(original.id)

  db.auth.getSession
    .mockResolvedValueOnce(user())
    .mockResolvedValueOnce(user('other'))

  await expect(remove()).rejects.toThrow('请回到原账号核对')
  result(8)
  await expect(remove()).rejects.toThrow('未能确认版本已删除')
  expect(notify).not.toHaveBeenCalled()
})

it('历史列表和版本摘要不取快照，恢复和快照读取同时约束简历与冻结状态', async () => {
  for (const load of [
    versions.listResumeVersions,
    versions.listResumeHistoryVersionSummaries,
  ]) {
    result([version])
    expect(await load(id)).toEqual([version])
    expect(db.select.mock.calls.at(-1)![0]).not.toContain('snapshot')
  }

  result(version)
  await versions.getFrozenVersionForRestore(id, 7)
  result(version)

  expect(await versions.readVersionSnapshot(7, id)).toEqual(version.snapshot)

  expect(db.eq.mock.calls.slice(-4)).toEqual([
    ['id', 7],
    ['user_id', 'owner'],
    ['resume_id', id],
    ['status', 'frozen'],
  ])
})

it('分享读取保留版本正文和修订信息，同时限定用户、简历与版本', async () => {
  const release = {
    ...version,
    resume_id: id,
    document_revision: 4,
    projection_reference_date: '2026-12-23',
  }

  result(release)

  expect(await versions.getResumeVersionForShare(id, 7)).toEqual(release)

  expect(db.eq.mock.calls).toEqual([
    ['id', 7],
    ['resume_id', id],
    ['user_id', 'owner'],
  ])

  const fields = db.select.mock.calls[0][0]
    .split(',')
    .map((field: string) => field.trim())

  expect(fields).toEqual(
    expect.arrayContaining([
      'snapshot',
      'document_revision',
      'projection_reference_date',
    ]),
  )
})

it('普通保存拒绝无效的结果，浏览器不写入操作日志或正文', async () => {
  const storage = new Map<string, string>()

  vi.stubGlobal('sessionStorage', {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, value: string) => storage.set(k, value),
    removeItem: (k: string) => storage.delete(k),
  })

  const save = () =>
    mutations.createResumeHistoryVersion({
      resume_id: id,
      version_name: '待核实的备注',
      snapshot: { text: '个人正文' },
    })

  const reply = (mismatch: Record<string, unknown>) =>
    resolveRequest.mockImplementationOnce(() => {
      const { p_operation, p_command } = db.rpc.mock.calls.at(-1)![1]

      return {
        data: {
          operation_id: p_operation,
          resume_id: id,
          active_id: null,
          kind: 'manual',
          replayed: true,
          version: {
            ...original,
            projection_reference_date: p_command.projection_reference_date,
          },
          ...mismatch,
        },
      }
    })

  for (const mismatch of [
    { operation_id: crypto.randomUUID() },
    { resume_id: crypto.randomUUID() },
    { version: { ...original, user_id: 'other' } },
  ]) {
    reply(mismatch)
    await expect(save()).rejects.toThrow('未能确认')
  }

  expect(storage.size).toBe(0)
  expect(JSON.stringify([...storage])).not.toMatch(/待核实的备注|个人正文/)
  expect(notify).not.toHaveBeenCalled()
  reply({})
  await save()
  expect(storage.size).toBe(0)

  expect(
    new Set(db.rpc.mock.calls.map((call) => call[1].p_operation)).size,
  ).toBe(1)

  expect(notify).toHaveBeenCalledOnce()
})
