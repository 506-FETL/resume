import { beforeEach, expect, test, vi } from 'vitest'
import {
  db,
  id,
  setupDB,
  first,
  last,
  version,
  delayed,
  record,
  oldSnapshot,
  switchAccount,
  range,
} from './records'
import useHistoryStore from '../store'
import { DEFAULT_VERSION_FILTER as all } from '../filter'
import { createMetadataDraft } from '../utils/metadata'
import { ResumeNotFoundError } from '@/modules/resume/contracts/identity'
import {
  useJobOptions,
  useResumeOptions,
  resetHistoryOptions,
} from '../store/options'

const state = useHistoryStore.getState

const draft = () => ({
  ...createMetadataDraft(),
  versionName: '  投递版  ',
  tags: ['前端', '前端'],
})

beforeEach(async () => {
  setupDB()
  switchAccount('owner')
  resetHistoryOptions()
  await state().init(null)
  state().resetJobOptions()
})

test('本地简历不会查询云端，当前简历与时间线分别失败、重试；检测到目标已删除后移除旧正文', async () => {
  await state().init('local-a')
  expect(state().error).toContain('请先同步到云端')
  expect(db.resume).not.toHaveBeenCalled()
  db.resume.mockRejectedValueOnce(new Error('简历读取失败'))
  db.timeline.mockRejectedValueOnce(new Error('时间线读取失败'))
  await state().init(id)

  expect(state()).toMatchObject({
    currentResumeError: '简历读取失败',
    versionsError: '时间线读取失败',
  })

  await state().reloadVersions()
  expect(state().versionTotal).toBe(3)
  expect(await state().saveCurrentVersion(draft())).toBeNull()
  await state().reloadCurrentResume()
  expect(state().currentResume?.displayName).toBe('开发简历')
  db.resume.mockRejectedValueOnce(new ResumeNotFoundError())
  await state().reload()
  expect(state().currentResume).toBeNull()
  expect(state().currentResumeMissing).toBe(true)
})

const pendingRestore = {
  operation_id: 'first',
  target_no: 2,
  restored_id: 4,
  version_exists: true,
  still_current: true,
}

test('回执核对失败仍能读正文和时间线，刷新后仅确认已完成的恢复，不再次写入', async () => {
  db.pending.mockRejectedValueOnce(new Error('恢复查询暂不可用'))
  await state().init(id)

  expect(db.toast.error).toHaveBeenCalledExactlyOnceWith(
    '暂时无法核对上次恢复结果，请刷新版本记录后再试',
  )

  expect(state().currentResume?.snapshot.basics.name).toBe('当前姓名')
  expect(state().versionTotal).toBe(3)
  expect(db.acknowledge).not.toHaveBeenCalled()

  db.pending.mockResolvedValueOnce([
    {
      ...pendingRestore,
      operation_id: 'second',
      target_no: 3,
      restored_id: 5,
      still_current: false,
    },
    pendingRestore,
  ])

  db.acknowledge.mockRejectedValueOnce(new Error('确认失败'))
  await state().reload()

  expect(db.pending).toHaveBeenLastCalledWith('owner', id)

  expect(db.toast.info).toHaveBeenCalledWith(
    '此前已完成 2 次恢复，最后一次恢复到 V3。此后简历又有修改。',
  )

  expect(db.acknowledge).toHaveBeenCalledExactlyOnceWith('owner', id, [
    'second',
    'first',
  ])

  expect(db.toast.error).toHaveBeenCalledOnce()
  expect(db.restore).not.toHaveBeenCalled()
})

test.each([
  [true, '请核对当前内容'],
  [false, '恢复记录后来已被删除'],
] as const)(
  '恢复记录仍存在为 %s 时按服务端事实提示并确认',
  async (exists, message) => {
    db.pending.mockResolvedValueOnce([
      { ...pendingRestore, version_exists: exists },
    ])

    await state().init(id)

    expect(db.toast.info).toHaveBeenCalledWith(
      '此前已恢复到 V2。' + message + '。',
    )

    expect(db.acknowledge).toHaveBeenCalledExactlyOnceWith('owner', id, [
      'first',
    ])

    expect(db.restore).not.toHaveBeenCalled()
  },
)

test('账号切换再切回原简历时，上一轮回执不能弹提示或被新会话自动确认', async () => {
  const old = delayed<(typeof pendingRestore)[]>()

  db.pending.mockReturnValueOnce(old.promise)
  await state().init(id)
  switchAccount('other')
  switchAccount('owner')
  await state().init(id)
  old.resolve([pendingRestore])
  await old.promise
  expect(db.toast.info).not.toHaveBeenCalled()
  expect(db.acknowledge).not.toHaveBeenCalled()
})

test('相同筛选去空格忽略大小写合并请求，跨页迟到结果只填充缓存，越界页返回最后有效页', async () => {
  await state().init(id)

  const delayedPage = delayed<typeof first>()

  db.timeline.mockReturnValueOnce(delayedPage.promise)

  const filter = { ...all, keyword: 'Aa' }
  const stale = state().showVersionPage(filter, 0)
  const duplicate = state().showVersionPage({ ...filter, keyword: ' aa ' }, 0)

  expect(db.timeline).toHaveBeenCalledTimes(2)
  await state().showVersionPage(all, 1)
  delayedPage.resolve({ ...first, total: 1, items: [version(2)] })
  await Promise.all([stale, duplicate])
  expect(state().timelineVersions[0].id).toBe(1)
  await state().showVersionPage(filter, 0)
  expect(state().timelineVersions[0].id).toBe(2)
  expect(state().matchingVersions).toBe(1)
  expect(db.timeline).toHaveBeenCalledTimes(3)
  await state().showVersionPage(all, 8)
  expect(state().versionPage).toBe(1)
  expect(state().timelineVersions[0].id).toBe(1)
})

test('读取正文并发去重，失败允许重试，完成后复用缓存，账户 A → B → A 后丢弃迟到正文、时间线和岗位', async () => {
  await state().init(id)
  db.snapshot.mockRejectedValueOnce(new Error('正文读取失败'))
  expect(await state().loadVersionSnapshot(2)).toBeNull()
  expect(state().snapshotErrors[2]).toBe('正文读取失败')

  const a = state().loadVersionSnapshot(2)
  const b = state().loadVersionSnapshot(2)

  expect(await a).toBe(await b)
  expect(await state().loadVersionSnapshot(2)).toBe(await a)
  expect(db.snapshot).toHaveBeenCalledTimes(2)
  expect(state().snapshotErrors).toEqual({})

  const snapshot = delayed<object>()
  const jobs = delayed<object[]>()
  const page = delayed<typeof last>()

  db.snapshot.mockReturnValueOnce(snapshot.promise)
  db.jobs.mockReturnValueOnce(jobs.promise)
  db.timeline.mockReturnValueOnce(page.promise)

  const work = [
    state().loadVersionSnapshot(3),
    state().loadJobOptions('x'),
    state().showVersionPage(all, 1),
  ]

  switchAccount('other')
  switchAccount('owner')
  await state().init(id)
  snapshot.resolve(oldSnapshot)
  jobs.resolve([{ id: 'x' }])
  page.resolve(last)
  await Promise.all(work)

  expect(state()).toMatchObject({
    versionPage: 0,
    snapshotCache: {},
    jobOptions: {},
    snapshotErrors: {},
  })

  expect(Object.keys(state().snapshotCache)).toHaveLength(0)
  expect(state().jobOptions.x).toBeUndefined()
  expect(state().timelineVersions.map((v) => v.id)).toEqual([3, 2])
})

test('保存失败释放忙碌状态，重试按当前内容和修改时间提交，新增后匹配最新摘要时不再保存', async () => {
  await state().init(id)
  db.create.mockRejectedValueOnce(new Error('存储失败'))
  expect(await state().saveCurrentVersion(draft())).toBeNull()
  expect(db.toast.error).toHaveBeenCalledWith('存储失败')

  const created = state().saveCurrentVersion(draft())

  expect(state().savingCurrent).toBe(true)
  expect(await state().saveCurrentVersion(draft())).toBeNull()

  const result = await created

  expect(db.create).toHaveBeenCalledWith(
    expect.objectContaining({
      resume_id: id,
      version_name: '投递版',
      tags: ['前端'],
      base_updated_at: record.updated_at,
      source_type: 'manual',
    }),
    expect.any(Function),
  )

  expect(state().versionTotal).toBe(4)
  expect(state().timelineVersions.map((v) => v.id)).toEqual([4, 3])
  expect(state().snapshotCache[4]).toBe(result?.snapshot)
  expect(await state().saveCurrentVersion(draft())).toBeNull()
  expect(db.toast.info).toHaveBeenCalledWith('内容没有变化，已是最新版本')
  expect(db.create).toHaveBeenCalledTimes(2)
})

test('编辑未改变元数据时不写入，失败保留原记录，成功使原记录退出当前搜索并同步未筛选的缓存', async () => {
  await state().init(id)

  const existing = state().versions[0]

  await state().updateVersionMetadata(existing, createMetadataDraft(existing))

  expect(db.update).not.toHaveBeenCalled()
  db.timeline.mockResolvedValueOnce({ ...first, total: 1, items: [version(3)] })
  await state().showVersionPage({ ...all, keyword: '草稿3' }, 0)
  db.update.mockRejectedValueOnce(new Error('没有权限'))
  expect(await state().updateVersionMetadata(existing, draft())).toBeNull()
  expect(state().timelineVersions[0].version_name).toBe('草稿3')
  await state().updateVersionMetadata(existing, draft())
  expect(state().timelineVersions).toEqual([])
  expect(state().matchingVersions).toBe(0)
  expect(state().versionTotal).toBe(3)
  await state().showVersionPage(all, 0)
  expect(state().timelineVersions[0].version_name).toBe('投递版')
  expect(db.timeline).toHaveBeenCalledTimes(2)
})

test('先前已提交的历史版本只重读时间线，不重复增加版本数', async () => {
  await state().init(id)

  db.create.mockResolvedValueOnce({
    ...version(3),
    snapshot: oldSnapshot,
    replayed: true,
  })

  await state().saveCurrentVersion(draft())
  expect(state().versionTotal).toBe(3)
  expect(db.timeline).toHaveBeenCalledTimes(2)

  expect(db.toast.info).toHaveBeenCalledWith(
    '此前已保存该版本，正在刷新历史记录',
  )
})

function selection() {
  return {
    resumeId: id,
    versionId: 2,
    operationId: crypto.randomUUID(),
    revision: record.updated_at,
    targetNo: version(2).version_no,
    targetRevision: version(2).updated_at,
    generation: state().snapshotGeneration,
  }
}

test('恢复失败不留下半份备份，按原操作重试只使用原子事务返回的快照和元数据', async () => {
  await state().init(id)

  const target = selection()

  db.restore.mockResolvedValueOnce({
    status: 'unconfirmed',
    error: new Error('待核实'),
  })

  expect(await state().restoreVersion(target, 'with_backup')).toBeNull()
  expect(state().restoring).toBe(false)
  expect(state().versionTotal).toBe(3)
  expect(db.acknowledge).not.toHaveBeenCalled()

  db.restore.mockImplementationOnce(async (input) => ({
    status: 'committed',
    current: { ...record, display_name: '恢复简历' },
    restored: {
      ...version(5),
      snapshot: oldSnapshot,
      content_hash: 'restored-hash',
    },
    backup: { ...version(4), snapshot: input.currentSnapshot },
    contentHash: 'restored-hash',
  }))

  const result = await state().restoreVersion(target, 'with_backup')

  expect(db.snapshot).not.toHaveBeenCalled()
  expect(db.acknowledge).toHaveBeenCalledWith('owner', id, [target.operationId])

  expect(db.restore).toHaveBeenCalledWith(
    expect.objectContaining({
      resumeId: id,
      strategy: 'with_backup',
      currentUpdatedAt: record.updated_at,
    }),
    expect.anything(),
  )

  expect(result?.version_no).toBe(5)
  expect(state().currentResume?.displayName).toBe('恢复简历')
  expect(state().currentResume?.snapshot.basics.name).toBe('历史姓名')
  expect(state().snapshotCache[4].basics.name).toBe('当前姓名')
  expect(state().versionTotal).toBe(5)
  expect(state().timelineVersions.map((v) => v.id)).toEqual([5, 4])
})

test('恢复重放只重读最新简历，不能用旧正文覆盖后续编辑', async () => {
  await state().init(id)
  db.resume.mockResolvedValueOnce({ ...record, display_name: '后续编辑' })
  await state().restoreVersion(selection(), 'without_backup')
  expect(state().currentResume?.displayName).toBe('后续编辑')
  expect(state().versionTotal).toBe(3)
  expect(db.snapshot).not.toHaveBeenCalled()
})

function removeVersion(no: number) {
  const row = version(no)

  return state().deleteVersion(
    {
      ownerId: 'owner',
      resumeId: id,
      resumeName: record.display_name,
      versionId: no,
      versionNo: no,
      name: row.version_name,
      revision: row.updated_at,
      events: [],
    },
    state().snapshotGeneration,
  )
}

test('删除末页唯一版本后清除该正文，页码回退；删除最新版本时重新确认最新摘要', async () => {
  await state().init(id)
  await state().showVersionPage(all, 1)
  await state().loadVersionSnapshot(1)
  db.remove.mockRejectedValueOnce(new Error('删除失败'))
  expect(await removeVersion(1)).toBe(false)
  expect(state().snapshotCache[1]).toBeTruthy()
  db.timeline.mockResolvedValueOnce({ ...last, total: 2, items: [] })
  expect(await removeVersion(1)).toBe(true)
  await vi.waitFor(() => expect(state().versionPage).toBe(0))
  expect(state().snapshotCache[1]).toBeUndefined()

  db.timeline.mockResolvedValueOnce({
    total: 1,
    items: [version(2)],
    latest: version(2),
  })

  expect(await removeVersion(3)).toBe(true)
  await vi.waitFor(() => expect(state().latestVersion?.id).toBe(2))
  expect(state().versionTotal).toBe(1)
  expect(state().deletingVersionId).toBeNull()
})

test('岗位读取合并在途，失败重试后命中缓存；选项首次探测一项，展开再按偏移读取', async () => {
  db.jobs.mockRejectedValueOnce(new Error('读取失败'))

  const pending = state().loadJobOptions('company')

  expect(state().loadJobOptions('company')).toBe(pending)
  await pending
  expect(state().jobOptions.company?.error).toBe('读取失败')
  await state().loadJobOptions('company')
  await state().loadJobOptions('company')
  expect(db.jobs).toHaveBeenCalledTimes(2)

  range
    .mockResolvedValueOnce({ data: [record] })
    .mockResolvedValueOnce({
      data: [{ ...record, resume_id: 'other', display_name: ' ' }],
    })
    .mockResolvedValueOnce({ error: new Error('未授权') })

  await useResumeOptions.getState().load('owner', 'probe')
  await useResumeOptions.getState().load('owner', 'open')
  expect(range).toHaveBeenNthCalledWith(1, 0, 0)
  expect(range).toHaveBeenNthCalledWith(2, 1, 10)

  expect(useResumeOptions.getState().items.map((i) => i.displayName)).toEqual([
    '开发简历',
    '未命名简历',
  ])

  await useJobOptions.getState().load('owner', 'open')
  expect(useJobOptions.getState().error).toBe('未授权')
})

test.each(['target-removed', 'target-edited', 'current-edited'])(
  '断线后 %s 只核实原恢复意图，不发送新正文',
  async (change) => {
    await state().init(id)

    const target = selection()

    db.restore.mockResolvedValueOnce({
      status: 'unconfirmed',
      error: new Error('断线'),
    })

    await state().restoreVersion(target, 'with_backup')

    if (change === 'current-edited')
      useHistoryStore.setState({
        currentResume: { ...state().currentResume!, updatedAt: 'changed' },
      })
    else
      useHistoryStore.setState({
        versions:
          change === 'target-removed'
            ? []
            : [{ ...version(2), updated_at: 'changed' }],
      })

    db.resume.mockResolvedValueOnce({ ...record, display_name: '后续编辑' })
    await state().restoreVersion(target, 'with_backup')

    expect(db.restore).toHaveBeenLastCalledWith(
      {
        ownerId: 'owner',
        resumeId: id,
        operationId: target.operationId,
        targetVersion: {
          id: 2,
          version_no: 2,
          updated_at: target.targetRevision,
        },
        strategy: 'with_backup',
        currentUpdatedAt: target.revision,
        verificationOnly: true,
      },
      expect.any(Function),
    )

    expect(state().currentResume?.displayName).toBe('后续编辑')
    expect(state().versionTotal).toBe(3)
  },
)
