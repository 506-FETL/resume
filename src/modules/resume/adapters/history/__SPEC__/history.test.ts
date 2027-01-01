import { it, expect, vi, afterEach } from 'vitest'
import {
  db,
  result,
  notify,
  resolveRequest,
  reject,
} from '../../../../../lib/transport/supabase/__SPEC__/query-client'
import { listHistoryVersionPage } from '../queries/timeline'
import * as mutations from '../mutations'
import * as versions from '../queries/versions'
import { deletionTarget, versionRow } from './fixtures'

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

  const op = crypto.randomUUID()

  await expect(
    mutations.createNextResumeVersion(id, '  归档  ', op),
  ).rejects.toThrow('未能确认')

  expect(notify).not.toHaveBeenCalled()
  respond(true)

  expect(await mutations.createNextResumeVersion(id, '归档', op)).toEqual({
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
})

it.each(['23505', 'PS409'])('快捷保存返回 %s 时提示刷新', async (code) => {
  reject('操作号冲突', { code })

  await expect(
    mutations.createNextResumeVersion(id, '冲突版本', crypto.randomUUID()),
  ).rejects.toThrow('刷新')
})

it.each(['manual', 'ai_optimize'] as const)(
  '保存 %s 以操作号去重，不保留浏览器操作日志',
  async (source_type) => {
    const operation_id = crypto.randomUUID()

    const save = (
      name = '初稿',
      idempotencyKey: string | undefined = undefined,
    ) =>
      mutations.createResumeHistoryVersion({
        resume_id: id,
        source_type,
        version_name: name,
        operation_id: idempotencyKey,
        snapshot: version.snapshot,
        base_updated_at: original.updated_at,
      })

    reject('断网')
    await expect(save('初稿', operation_id)).rejects.toThrow('未能确认')
    reject('断网')
    await expect(save('终稿')).rejects.toThrow('未能确认')

    expect(db.rpc.mock.calls[0][1].p_operation).toBe(operation_id)
    expect(db.rpc.mock.calls[1][1].p_command.version_name).toBe('终稿')

    respond(true)

    const saved = await save('初稿', operation_id)

    expect(saved.replayed).toBe(true)
    expect(saved).not.toHaveProperty('snapshot')
    expect(db.rpc.mock.calls[2][1].p_command.snapshot).toBe(version.snapshot)
    expect(db.rpc.mock.calls[0]).toEqual(db.rpc.mock.calls[2])
    expect(db.insert).not.toHaveBeenCalled()
    respond(false)
    await save()

    expect(db.rpc.mock.calls[3][1].p_operation).not.toBe(operation_id)
    expect(db.from).not.toHaveBeenCalled()
  },
)

it('版本时间线请求失败不能显示为空列表，重新读取不发已读请求', async () => {
  const page = { items: [], total: 0, latest: null }

  const read = () =>
    listHistoryVersionPage(
      id,
      {
        keyword: ' designER ',
        sort: 'oldest',
        milestoneOnly: true,
        source: 'manual',
      },
      0,
    )

  reject('未找到时间线查询', { code: 'PGRST202' })
  await expect(read()).rejects.toMatchObject({ code: 'PGRST202' })
  result(page)
  expect(await read()).toEqual(page)

  expect(db.rpc.mock.calls.map(([name]) => name)).toEqual([
    'list_history_version_page',
    'list_history_version_page',
  ])

  expect(db.rpc.mock.lastCall![1]).toMatchObject({
    p_keyword: 'designER',
    p_milestone_only: true,
    p_source: 'manual',
    p_oldest_first: true,
  })
})

it('元数据只更新变化字段，按版本编号删除并刷新历史查询', async () => {
  result({ ...original, version_name: '更新' })

  await mutations.updateResumeHistoryVersion(id, original, {
    version_name: '更新',
  })

  expect(db.update).toHaveBeenCalledExactlyOnceWith({ version_name: '更新' })
  expect(db.eq).toHaveBeenCalledWith('id', 7)
  expect(db.eq).toHaveBeenCalledWith('user_id', 'owner')
  expect(db.eq).toHaveBeenCalledWith('updated_at', original.updated_at)

  result(7)
  await mutations.deleteResumeHistoryVersion(deletion)

  expect(db.rpc).toHaveBeenLastCalledWith('delete_history_version', {
    p_version_id: 7,
  })

  expect(notify).toHaveBeenCalledExactlyOnceWith('owner', 'version')
})

it('版本信息已变化或回执指向另一版本时不接受保存结果', async () => {
  const save = () =>
    mutations.updateResumeHistoryVersion(id, original, {
      version_name: '新名称',
    })

  result(null)
  await expect(save()).rejects.toThrow('版本信息已变化')
  result({ ...original, id: 8 })
  await expect(save()).rejects.toThrow('未能确认版本信息已保存')
  expect(original.version_name).toBeNull()
})

it('助手删除前只取确认所需名称，不读取历史正文，分享占用时不广播', async () => {
  result({ ...original, resume: { display_name: '求职' } })

  expect(await mutations.readHistoryDeletionSummary(7)).toMatchObject({
    versionId: 7,
    resumeName: '求职',
  })

  expect(db.select.mock.calls[0][0]).not.toContain('snapshot')
  reject('in use', { code: 'PS412' })

  await expect(mutations.deleteResumeHistoryVersion(deletion)).rejects.toThrow(
    '仍被分享引用',
  )

  expect(notify).not.toHaveBeenCalled()
})

it('删除前已换号不提交，回执错位不广播成功', async () => {
  const remove = () => mutations.deleteResumeHistoryVersion(deletion)

  await expect(
    mutations.deleteResumeHistoryVersion({ ...deletion, ownerId: 'other' }),
  ).rejects.toThrow('账号已切换')

  expect(db.rpc).not.toHaveBeenCalled()

  result(8)
  await expect(remove()).rejects.toThrow('未能确认版本已删除')
  expect(notify).not.toHaveBeenCalled()
})

it('删除版本断线时只核对原简历下的目标编号，不重复删除', async () => {
  const remove = (data: unknown) => {
    resolveRequest.mockReturnValueOnce({
      error: { message: '断线' },
      status: 0,
    })

    result(data)

    return mutations.deleteResumeHistoryVersion(deletion)
  }

  const resume = { user_id: 'owner', resume_id: id, versions: [] }

  await expect(remove(null)).rejects.toThrow('未能确认')

  await expect(remove({ ...resume, user_id: 'other' })).rejects.toThrow(
    '未能确认',
  )

  await expect(remove({ ...resume, versions: [{ id: 7 }] })).rejects.toThrow(
    '未能确认',
  )

  expect(notify).not.toHaveBeenCalled()
  await expect(remove(resume)).resolves.toBeUndefined()
  expect(db.rpc).toHaveBeenCalledTimes(4)
  expect(db.eq).toHaveBeenCalledWith('versions.id', 7)
  expect(notify).toHaveBeenCalledOnce()
})

it('历史列表和版本摘要不取快照，恢复和快照读取同时约束简历与冻结状态', async () => {
  for (const load of [
    versions.listResumeVersions,
    versions.listResumeHistoryVersionSummaries,
  ]) {
    result([version])
    expect(await load(id)).toEqual([version])
    expect(db.select.mock.calls.at(-1)![0]).not.toContain('snapshot')
    result(null)
    await expect(load(id)).rejects.toThrow('返回格式异常')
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

  const operation_id = crypto.randomUUID()

  const save = () =>
    mutations.createResumeHistoryVersion({
      operation_id,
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
