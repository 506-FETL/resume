// @vitest-environment jsdom
import { afterEach, it, expect, vi } from 'vitest'
import {
  binding,
  cloud,
  database,
  session,
  toast,
  upload,
  seed,
  transaction,
} from './memory-database'
import {
  autoSyncOnLogin,
  hasOfflineResumesToSync,
} from '@/flows/resume/offline-transfer/sync'
import { prepareTransferTarget } from '@/composition/optimization/transfer'
import { syncOfflineResumesToCloud } from '@/modules/resume/adapters/offline-transfer'
import * as access from '@/flows/resume/access'
import * as storage from '@/modules/optimization/adapters/preparation/storage'
import {
  evidencePath,
  flushPendingEvidence,
  getEvidenceRevision,
  recordAppliedAiEvidence,
  subscribeEvidence,
} from '@/composition/optimization/evidence'
import { buildResumeSnapshot } from '@/modules/resume/domain/history/build-snapshot'
import { migrateOfflineResumesToCloud } from '../storage/transfer'
import { getOfflineResumeById } from '../queries'
import * as edits from '../mutations'
import * as variants from '../variants'
import { getDashboardOfflineResumes } from '../dashboard'
import {
  createOfflineResumeSearch,
  getOrderedOfflineResumeIds,
} from '../library-index'
import { LEGACY_STORAGE_KEY, readLegacyLocalAppearance } from '../appearance'

const id = 'local-test'

const snapshot = buildResumeSnapshot({
  templateBinding: binding,
  self_evaluation: { content: '原文' },
})

const change = {
  section: 'self_evaluation' as const,
  itemId: 'whole',
  fieldPath: 'content',
  before: '原文',
  after: '更新',
  reason: '优化',
  matchedKeywords: [],
}

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

it('失败后继续编辑再同步只固定目标 ID，成功后才移除本地副本，游客和本人来源随同转移', async () => {
  seed(id, { data: snapshot })

  for (const owner of [null, 'u', 'other']) {
    await storage.updatePreparation(id, owner, (record) => ({
      ...record,
      sourceText: owner ?? 'guest',
      resolutions: { [owner ?? 'guest']: { signature: 'v', reason: '核对' } },
    }))
  }

  upload.mockRejectedValueOnce(new Error('暂时离线'))

  const first = await syncOfflineResumesToCloud(prepareTransferTarget, [id, id])

  expect(first.failed).toBe(1)
  expect(first.errors[0]).toContain('暂时离线')

  const target = upload.mock.calls[0][3].resumeId

  await edits.updateOfflineResume(id, (latest) => ({
    ...latest,
    self_evaluation: { ...latest.self_evaluation!, content: '新内容' },
  }))

  const second = await syncOfflineResumesToCloud(prepareTransferTarget, [
    id,
    'missing',
  ])

  expect(second).toEqual({
    success: 1,
    failed: 0,
    successIds: [id],
    errors: [],
  })

  expect(upload.mock.calls[1][3]).toEqual({
    resumeId: target,
    expectedOwner: 'u',
  })

  expect(upload.mock.calls[1][0].self_evaluation.content).toBe('新内容')
  expect(await getOfflineResumeById(id)).toBeUndefined()

  const migrated = await storage.loadPreparation(target, 'u')

  expect(migrated.sourceText).toBe('u')
  expect(Object.keys(migrated.resolutions).sort()).toEqual(['guest', 'u'])
})

it('上传中改动、账户变化或返回错误目标时保留本地副本', async () => {
  seed(id)

  const run = (fn: Parameters<typeof migrateOfflineResumesToCloud>[0]) =>
    migrateOfflineResumesToCloud(fn, prepareTransferTarget, [id])

  const changed = await run(async (_, target) => {
    await edits.updateOfflineResumeMeta(id, { display_name: '新名称' })

    return target
  })

  expect(changed.errors[0]).toContain('新修改')
  expect((await run(async () => 'bad')).errors[0]).toContain('目标不一致')

  const switched = await run(async (_, target) => {
    session.mockResolvedValueOnce({ id: 'b' })

    return target
  })

  expect(switched.errors[0]).toContain('登录状态已改变')
  expect((await getOfflineResumeById(id))?.display_name).toBe('新名称')
})

it('自动同步仅上传已有简历，区分检查异常、登录过期与部分成功', async () => {
  await autoSyncOnLogin()
  expect(toast.promise).not.toHaveBeenCalled()
  database.count.mockRejectedValueOnce(new Error())
  expect(await hasOfflineResumesToSync()).toBe(false)

  expect(toast.error).toHaveBeenCalledWith(
    expect.stringContaining('检查本地简历失败'),
  )

  seed(id)
  seed('local-second')
  session.mockResolvedValueOnce(null)
  await autoSyncOnLogin()

  expect(toast.error).toHaveBeenLastCalledWith(
    expect.stringContaining('同步本地简历失败'),
  )

  toast.promise.mockClear()
  upload.mockRejectedValueOnce(new Error('离线'))
  await autoSyncOnLogin()

  const [task, options] = toast.promise.mock.calls[0]

  expect(options.success(await task)).toContain('成功 1 个，失败 1 个')
  expect(await hasOfflineResumesToSync()).toBe(true)
  await autoSyncOnLogin()

  expect(options.success(await toast.promise.mock.calls[1][0])).toContain(
    '成功同步 1 个',
  )

  expect(await hasOfflineResumesToSync()).toBe(false)
})

it('本地和云端读写分流，游客列表跳过云端，按字段读取不丢简历身份', async () => {
  seed(id, { data: snapshot })
  session.mockResolvedValueOnce(null)

  expect(await access.listAccessibleResumes()).toMatchObject([
    { storage: 'local' },
  ])

  expect(cloud.getResumeSummaries).not.toHaveBeenCalled()

  expect(await access.listAccessibleResumes(1)).toMatchObject([
    { storage: 'cloud' },
  ])

  expect(await access.getAccessibleResumeById(id)).toMatchObject({
    storage: 'local',
    templateBinding: binding,
  })

  expect(
    await access.getAccessibleResumeSection(id, 'self_evaluation'),
  ).toMatchObject({ self_evaluation: { content: '原文' } })

  expect(await access.getAccessibleResumeDerivedMetadata(id)).toBeNull()

  await access.updateAccessibleResumeMeta(id, {
    display_name: '新名称',
    description: '描述',
  })

  expect(await access.getAccessibleResumeMetadata(id)).toMatchObject({
    display_name: '新名称',
  })

  await access.deleteAccessibleResume(id)

  await expect(access.getAccessibleResumeById(id)).rejects.toMatchObject({
    code: 'RESUME_NOT_FOUND',
  })

  cloud.getResumeById.mockResolvedValue({
    resume_id: 'cloud',
    derived_metadata: { matchRate: 88 },
  })

  expect((await access.getAccessibleResumeById('cloud')).storage).toBe('cloud')

  expect((await access.getAccessibleResumeMetadata('cloud')).storage).toBe(
    'cloud',
  )

  await access.getAccessibleResumeSection('cloud', 'basics')
  expect(cloud.getResumeById).toHaveBeenLastCalledWith('cloud', 'basics')

  expect(await access.getAccessibleResumeDerivedMetadata('cloud')).toEqual({
    matchRate: 88,
  })

  await access.updateAccessibleResumeMeta('cloud', { display_name: '更新' })

  expect(cloud.updateResumeLibraryMeta).toHaveBeenCalledWith('cloud', {
    display_name: '更新',
  })

  await access.deleteAccessibleResume('cloud')
  expect(cloud.deleteResume).toHaveBeenCalledWith('cloud')
})

it('派生草稿重试校验父简历，应用改写不改原简历，同步时保留改写字段证据', async () => {
  const prepared = {
    mode: 'local' as const,
    operationId: 'test',
    resumeId: id,
    ownerId: null,
    displayName: '主简历',
    description: '',
    snapshot,
  }

  await expect(
    edits.createOfflineResumeFromSnapshot({
      ...prepared,
      operationId: 'other',
    }),
  ).rejects.toThrow('操作无效')

  const parent = await edits.createOfflineResumeFromSnapshot(prepared)

  const draft = {
    assertCurrent: () => {},
    parentResumeId: id,
    parentSnapshot: snapshot,
    jdText: '岗位',
    keywords: ['前端'],
  }

  const receipt = await variants.cloneOfflineResumeAsDraft(draft)
  const copy = receipt.draftId

  await expect(
    variants.cloneOfflineResumeAsDraft({ ...draft, draftId: id }),
  ).rejects.toThrow('派生目标不一致')

  await variants.markOfflineVariantFailed(receipt, '失败')
  expect((await getOfflineResumeById(copy))?.derived_status).toBe('failed')

  const resumed = await variants.cloneOfflineResumeAsDraft({
    ...draft,
    draftId: copy,
  })

  await variants.applyOfflineVariantChanges(
    resumed,
    {
      keywords: draft.keywords,
      matchRate: () => 1,
      generatedAt: 'now',
      changes: [change],
    },
    () => {},
  )

  expect(
    (await getOfflineResumeById(copy))?.derived_metadata?.keywords,
  ).toEqual(['前端'])

  expect((await getOfflineResumeById(id))?.data.self_evaluation?.content).toBe(
    '原文',
  )

  await syncOfflineResumesToCloud(prepareTransferTarget, [copy])

  const target = upload.mock.calls[0][3].resumeId

  expect((await storage.loadPreparation(target, 'u')).evidence).toMatchObject([
    { text: '更新', kind: 'ai' },
  ])

  await edits.deleteOfflineResume(id)
  await edits.undoOfflineDeletion(parent)

  await expect(
    variants.deleteOfflineDraftVariant({
      draftId: id,
      parentResumeId: null,
      status: 'generating',
      revision: parent.updated_at,
    }),
  ).rejects.toThrow('副本已更改')

  expect(await getOfflineResumeById(id)).toEqual(parent)
})

it('来源写失败可重试，按条目而非顺序匹配，清理过期确认', async () => {
  const listener = vi.fn()
  const unsub = subscribeEvidence(listener)
  const revision = getEvidenceRevision()
  const key = 'ai:work_experience:' + encodeURIComponent('/items/@a/workInfo')

  await storage.updatePreparation(id, 'u', (record) => ({
    ...record,
    resolutions: { [key]: { signature: '旧', reason: '确认' } },
  }))

  transaction.mockImplementationOnce(() => {
    throw new Error('离线')
  })

  await recordAppliedAiEvidence(id, 'u', 'work_experience', {
    items: [{ entryId: 'a', workInfo: '新文' }],
  })

  expect(toast.error).toHaveBeenCalledOnce()
  expect(getEvidenceRevision()).toBe(revision + 2)
  expect(listener).toHaveBeenCalledTimes(2)
  unsub()
  await flushPendingEvidence(id, 'u')

  const record = await storage.loadPreparation(id, 'u')

  expect(record.resolutions).toEqual({})
  expect(evidencePath(record.evidence[0])).toBe('/items/@a/workInfo')

  expect(
    evidencePath({ ...record.evidence[0], id: 'ai:work_experience:%' }),
  ).toBeNull()
})

it('旧记录用创建时间回退，缺日期记录排在后面，摘要可分页和跨页搜索', async () => {
  seed(id, { updated_at: '', created_at: '2026-03-01' })
  seed('local-a', { display_name: 'ABC' })
  seed('local-z', { updated_at: '', created_at: '' })

  expect(
    (await getDashboardOfflineResumes()).items.map((row) => row.resume_id),
  ).toEqual([id, 'local-a'])

  expect(await getOrderedOfflineResumeIds(2, 1)).toEqual(['local-z', id])
  expect(await createOfflineResumeSearch()('abc')).toEqual(['local-a'])
  await edits.clearAllOfflineResumes()
  seed(id, { updated_at: '', created_at: '' })
  expect((await getDashboardOfflineResumes()).items[0].resume_id).toBe(id)
  localStorage.setItem(LEGACY_STORAGE_KEY, 'broken')
  expect(readLegacyLocalAppearance()).toBeNull()
  localStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify({ state: snapshot }))
  expect(readLegacyLocalAppearance()).toMatchObject({ font: snapshot.font })
})
