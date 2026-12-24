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
import { getOfflineResumeById } from '@/composition/library/local-documents'
import { resumeDeletionTarget } from '../../../contracts/deletion'
import { TransferConflict } from '../../../domain/transfer'
import * as edits from '../mutations'
import * as variants from '../variants'
import { getDashboardOfflineResumes } from '../dashboard'
import {
  createOfflineResumeSearch,
  getOrderedOfflineResumeIds,
} from '../library-index'
import { LEGACY_STORAGE_KEY, readLegacyLocalAppearance } from '../appearance'

const id = 'local-test'

async function removeLocal(id: string) {
  const row = await getOfflineResumeById(id)

  if (!row) throw Error('本地简历不存在')

  return edits.deleteOfflineResumes({
    source: 'library',
    targets: [resumeDeletionTarget(row)],
    available: () => true,
  })
}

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

  const first = await syncOfflineResumesToCloud(
    getOfflineResumeById,
    prepareTransferTarget,
    [id, id],
  )

  expect(first.unconfirmed).toBe(1)

  expect(first.items[0]).toMatchObject({
    id,
    status: 'unconfirmed',
    message: '暂时离线',
  })

  const target = upload.mock.calls[0][3].resumeId

  expect(await storage.findPreparation(target, 'u')).toBeNull()

  await edits.updateOfflineResume(id, (latest) => ({
    ...latest,
    self_evaluation: { ...latest.self_evaluation!, content: '新内容' },
  }))

  const second = await syncOfflineResumesToCloud(
    getOfflineResumeById,
    prepareTransferTarget,
    [id, 'missing'],
  )

  expect(second).toEqual({
    success: 1,
    failed: 0,
    deferred: 0,
    successIds: [id],
    unconfirmed: 0,
    cleanupPending: 0,
    conflicts: 0,
    items: [
      { id, status: 'synced', targetId: target },
      { id: 'missing', status: 'missing' },
    ],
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

  const run = (fn: Parameters<typeof migrateOfflineResumesToCloud>[1]) =>
    migrateOfflineResumesToCloud(
      getOfflineResumeById,
      fn,
      prepareTransferTarget,
      [id],
    )

  const changed = await run(async (_, target) => {
    await edits.updateOfflineResumeMeta(
      id,
      { display_name: '新名称' },
      { display_name: id },
    )

    return target
  })

  expect(changed.items[0]).toMatchObject({
    status: 'cleanup-pending',
    message: expect.stringContaining('新修改'),
  })

  expect((await run(async () => 'bad')).items[0]).toMatchObject({
    status: 'unconfirmed',
    message: expect.stringContaining('目标不一致'),
  })

  const switched = await run(async (_, target) => {
    session.mockResolvedValueOnce({ id: 'b' })

    return target
  })

  expect(switched.items[0]).toMatchObject({
    status: 'cleanup-pending',
    message: expect.stringContaining('登录状态已改变'),
  })

  expect((await getOfflineResumeById(id))?.display_name).toBe('新名称')
})

it('同批确认上传、待核实、云端冲突、清理失败和准备失败分别报告，重试复用原目标', async () => {
  const names = ['ok', 'unknown', 'conflict', 'changed', 'failed'].map(
    (name) => 'local-' + name,
  )

  names.forEach((id) => seed(id, { data: snapshot }))

  const result = await migrateOfflineResumesToCloud(
    getOfflineResumeById,
    async (resume, target) => {
      if (resume.display_name === 'local-unknown') throw Error('响应丢失')
      if (resume.display_name === 'local-conflict') throw new TransferConflict()
      if (resume.display_name === 'local-changed')
        await edits.updateOfflineResumeMeta(
          'local-changed',
          { display_name: '修改' },
          { display_name: 'local-changed' },
        )

      return target
    },
    async (row, owner) => {
      if (row.resume_id === 'local-failed') throw Error('准备失败')

      return prepareTransferTarget(row, owner)
    },
    names,
  )

  expect(result).toMatchObject({
    successIds: ['local-ok'],
    failed: 1,
    unconfirmed: 1,
    cleanupPending: 1,
    conflicts: 1,
  })

  expect(result.items.map((item) => item.status)).toEqual([
    'synced',
    'unconfirmed',
    'conflict',
    'cleanup-pending',
    'failed',
  ])

  expect(await getOfflineResumeById('local-ok')).toBeUndefined()

  expect((await getOfflineResumeById('local-changed'))?.display_name).toBe(
    '修改',
  )

  expect(await database.count('resumes')).toBe(4)

  const retry = await syncOfflineResumesToCloud(
    getOfflineResumeById,
    prepareTransferTarget,
    ['local-unknown'],
  )

  expect(result.items[1]).toMatchObject({
    targetId: upload.mock.calls[0][3].resumeId,
  })

  expect(retry.successIds).toEqual(['local-unknown'])
})

it('上传中开始生成副本时保留父稿，仍在生成的副本暂不上传，其他简历照常同步', async () => {
  const child = 'local-child'
  const spare = 'local-spare'

  seed(id, { data: snapshot })
  seed(spare, { data: snapshot })

  const sent: string[] = []

  const result = await migrateOfflineResumesToCloud(
    getOfflineResumeById,
    async (row, target) => {
      sent.push(row.display_name)

      if (row.display_name === id)
        seed(child, {
          data: snapshot,
          parent_resume_id: id,
          derived_status: 'generating',
        })

      return target
    },
    prepareTransferTarget,
    [id, child, spare],
  )

  expect(sent).toEqual([id, spare])

  expect(result).toMatchObject({
    cleanupPending: 1,
    deferred: 1,
    successIds: [spare],
  })

  expect(result.items.map((item) => item.status)).toEqual([
    'cleanup-pending',
    'deferred',
    'synced',
  ])

  expect(await getOfflineResumeById(id)).toBeDefined()
  expect((await getOfflineResumeById(child))?.derived_status).toBe('generating')
  expect(await getOfflineResumeById(spare)).toBeUndefined()

  seed(child, { data: snapshot, parent_resume_id: id, derived_status: 'ready' })

  const retry = await syncOfflineResumesToCloud(
    getOfflineResumeById,
    prepareTransferTarget,
    [id, child],
  )

  expect(retry.successIds).toEqual([id, child])

  expect(result.items[0]).toMatchObject({
    targetId: upload.mock.calls[0][3].resumeId,
  })
})

it('普通删除源稿仍按用户确认中断派生，迁移清理不能沿用这一语义', async () => {
  const child = 'local-child'

  seed(id, { data: snapshot })

  seed(child, {
    data: snapshot,
    parent_resume_id: id,
    derived_status: 'generating',
  })

  await removeLocal(id)
  expect(await getOfflineResumeById(id)).toBeUndefined()

  expect(await getOfflineResumeById(child)).toMatchObject({
    derived_status: 'failed',
    description: '派生失败：源简历已删除',
  })
})

it('云端冲突不修改目标检查记录，成功后保留目标较新的核对结果，清理重试不复活已撤销记录', async () => {
  seed(id, { data: snapshot })

  const original = { signature: 'local', reason: '旧确认' }
  const current = { signature: 'cloud', reason: '最新确认' }

  await storage.updatePreparation(id, 'u', (row) => ({
    ...row,
    sourceText: '旧文本',
    resolutions: { same: original, onlyLocal: original },
  }))

  const { targetId } = await storage.prepareOfflineTransfer(id, 'u')

  await storage.updatePreparation(targetId, 'u', (row) => ({
    ...row,
    sourceText: '新文本',
    resolutions: { same: current },
  }))

  const sync = () =>
    syncOfflineResumesToCloud(getOfflineResumeById, prepareTransferTarget, [id])

  upload.mockRejectedValueOnce(new TransferConflict())
  await expect(sync()).resolves.toMatchObject({ conflicts: 1 })

  expect(await storage.loadPreparation(targetId, 'u')).toEqual({
    sourceText: '新文本',
    resolutions: { same: current },
    evidence: [],
  })

  expect(await getOfflineResumeById(id)).toBeDefined()

  seed('local-child', {
    data: snapshot,
    parent_resume_id: id,
    derived_status: 'generating',
  })

  await expect(sync()).resolves.toMatchObject({ cleanupPending: 1 })

  expect(await storage.loadPreparation(targetId, 'u')).toMatchObject({
    sourceText: '新文本',
    resolutions: { same: current, onlyLocal: original },
  })

  await storage.updatePreparation(targetId, 'u', (row) => ({
    ...row,
    resolutions: { same: current },
  }))

  seed('local-child', {
    data: snapshot,
    parent_resume_id: id,
    derived_status: 'ready',
  })

  await expect(sync()).resolves.toMatchObject({ successIds: [id] })

  expect((await storage.loadPreparation(targetId, 'u')).resolutions).toEqual({
    same: current,
  })
})

it('上传已确认但检查记录写入失败时保留本地稿，重试复用原目标', async () => {
  seed(id, { data: snapshot })

  const result = await migrateOfflineResumesToCloud(
    getOfflineResumeById,
    async (_, target) => target,
    async (row, owner) => {
      const reservation = await prepareTransferTarget(row, owner)

      return {
        ...reservation,
        async copyPreparation() {
          throw Error('存储空间不足')
        },
      }
    },
    [id],
  )

  expect(result.items[0]).toMatchObject({
    status: 'cleanup-pending',
    message: '存储空间不足',
  })

  expect(await getOfflineResumeById(id)).toBeDefined()

  const retry = await syncOfflineResumesToCloud(
    getOfflineResumeById,
    prepareTransferTarget,
    [id],
  )

  expect(retry.successIds).toEqual([id])

  expect(result.items[0]).toMatchObject({
    targetId: upload.mock.calls[0][3].resumeId,
  })
})

it('未选择简历时不上传，登录过期时也不改动本地副本', async () => {
  seed(id)

  await syncOfflineResumesToCloud(
    getOfflineResumeById,
    prepareTransferTarget,
    [],
  )

  session.mockResolvedValueOnce(null)

  await expect(
    syncOfflineResumesToCloud(getOfflineResumeById, prepareTransferTarget, [
      id,
    ]),
  ).rejects.toThrow('未登录')

  expect(upload).not.toHaveBeenCalled()
  expect(await getOfflineResumeById(id)).toBeTruthy()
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

  await access.updateAccessibleResumeMeta(
    id,
    {
      display_name: '新名称',
      description: '描述',
    },
    { display_name: id, description: '' },
  )

  expect(await access.getAccessibleResumeMetadata(id)).toMatchObject({
    display_name: '新名称',
  })

  await removeLocal(id)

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

  await access.updateAccessibleResumeMeta(
    'cloud',
    { display_name: '更新' },
    { display_name: '旧名称' },
  )

  expect(cloud.updateResumeLibraryMeta).toHaveBeenCalledWith(
    'cloud',
    {
      display_name: '更新',
    },
    { display_name: '旧名称' },
  )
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

  await syncOfflineResumesToCloud(getOfflineResumeById, prepareTransferTarget, [
    copy,
  ])

  const target = upload.mock.calls[0][3].resumeId

  expect((await storage.loadPreparation(target, 'u')).evidence).toMatchObject([
    { text: '更新', kind: 'ai' },
  ])

  await removeLocal(id)
  await edits.undoOfflineDeletion(parent)

  await expect(
    variants.deleteOfflineDraftVariant({
      draftId: id,
      parentResumeId: null,
      status: 'generating',
      revision: parent.updated_at,
    }),
  ).rejects.toThrow('副本已更改')

  const restored = await getOfflineResumeById(id)

  expect(restored).toEqual({ ...parent, updated_at: expect.any(String) })

  expect(Date.parse(restored!.updated_at)).toBeGreaterThan(
    Date.parse(parent.updated_at),
  )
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
  await database.clear('resumes')
  seed(id, { updated_at: '', created_at: '' })
  expect((await getDashboardOfflineResumes()).items[0].resume_id).toBe(id)
  localStorage.setItem(LEGACY_STORAGE_KEY, 'broken')
  expect(readLegacyLocalAppearance()).toBeNull()
  localStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify({ state: snapshot }))
  expect(readLegacyLocalAppearance()).toMatchObject({ font: snapshot.font })
})

it.each([true, false])(
  '删除集合中的生成副本已变化时保护父稿，仅删除无关稿件，子稿在前 %s',
  async (childFirst) => {
    const child = 'local-child'
    const spare = 'local-spare'

    seed(id, { data: snapshot })

    seed(child, {
      data: snapshot,
      parent_resume_id: id,
      derived_status: 'ready',
    })

    seed(spare, { data: snapshot })

    const ids = childFirst ? [child, id, spare] : [id, child, spare]

    const targets = await Promise.all(
      ids.map(async (key) =>
        resumeDeletionTarget((await getOfflineResumeById(key))!),
      ),
    )

    seed(child, {
      data: snapshot,
      parent_resume_id: id,
      derived_status: 'generating',
      updated_at: '2026-10-01',
    })

    const receipts = await edits.deleteOfflineResumes({
      source: 'library',
      targets,
      available: () => true,
    })

    expect(receipts.map((item) => item.status)).toEqual([
      'changed',
      'changed',
      'removed',
    ])

    expect(await getOfflineResumeById(id)).toBeDefined()

    expect((await getOfflineResumeById(child))?.derived_status).toBe(
      'generating',
    )

    expect(await getOfflineResumeById(spare)).toBeUndefined()
  },
)
