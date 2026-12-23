import { it, expect, vi, afterEach } from 'vitest'
import {
  db,
  result,
  notify,
  resolveRequest,
  reject,
} from '../../../../../lib/transport/supabase/__SPEC__/query-client'
import * as mutations from '../mutations'
import * as versions from '../queries/versions'
import { deletionTarget, versionRow } from './fixtures'
import { inspectResumeRestore } from '../restore'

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

it('快捷保存回执异常时沿用同一活动版本和操作号，确认后新请求另取操作号', async () => {
  const baseline = { current_version_id: 7, updated_at: original.updated_at }

  result(baseline)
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

  expect(db.from).toHaveBeenCalledOnce()
  expect(db.rpc.mock.calls[0]).toEqual(db.rpc.mock.calls[1])

  expect(db.rpc).toHaveBeenCalledWith('save_resume_version_once', {
    p_owner: 'owner',
    p_operation: expect.any(String),
    p_resume_id: id,
    p_kind: 'quick',
    p_command: {
      base_updated_at: original.updated_at,
      active_id: 7,
      version_name: '归档',
    },
  })

  result(baseline)
  respond(false)
  await mutations.createNextResumeVersion(id, '归档')

  expect(db.rpc.mock.calls[2][1].p_operation).not.toBe(
    db.rpc.mock.calls[0][1].p_operation,
  )
})

it.each(['manual', 'ai_optimize'] as const)(
  '保存 %s 丢响应后复用原意图，修改标签不能复用，重放成功不阻止下一次保存',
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

    expect(db.rpc.mock.calls[0][1].p_operation).not.toBe(
      db.rpc.mock.calls[1][1].p_operation,
    )

    respond(true)

    const saved = await save()

    expect(saved.replayed).toBe(true)
    expect(saved.snapshot).toBe(version.snapshot)
    expect(db.rpc.mock.calls[0]).toEqual(db.rpc.mock.calls[2])
    expect(db.insert).not.toHaveBeenCalled()
    respond(false)
    await save()

    expect(db.rpc.mock.calls[3][1].p_operation).not.toBe(
      db.rpc.mock.calls[0][1].p_operation,
    )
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

it('回执账号、操作或版本不一致时不发布通知，页面只临时保留摘要和操作标记', async () => {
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

  expect(storage.size).toBe(1)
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
