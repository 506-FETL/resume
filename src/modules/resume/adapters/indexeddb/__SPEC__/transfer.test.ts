// @vitest-environment jsdom
import { afterEach, it, expect, vi } from 'vitest'
import {
  binding,
  cloud,
  database,
  session,
  toast,
  upload,
  verifyTarget,
  seed,
  transaction,
} from './memory-database'
import { prepareTransferTarget } from '@/modules/optimization/adapters/transfer-service'
import { syncOfflineResumesToCloud } from '@/modules/resume/adapters/migration'
import * as access from '@/modules/resume/flows/access'
import { prepareOfflineTransfer } from '@/modules/optimization/adapters/preparation/offline-transfer'
import * as storage from '@/modules/optimization/adapters/preparation/storage'
import {
  evidencePath,
  flushPendingEvidence,
  getEvidenceRevision,
  recordAppliedAiEvidence,
  subscribeEvidence,
} from '@/modules/optimization/adapters/evidence-service'
import { buildResumeSnapshot } from '@/modules/resume/domain/history/build-snapshot'
import { mapSourceToPersistedSnapshot } from '../../../domain/snapshot'
import { migrateOfflineResumesToCloud } from '../storage/transfer'
import { getOfflineResumeById } from '@/modules/resume/library/adapters/local-documents'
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

function receipt({ targetId }: { targetId: string }) {
  return { targetId, verifyBeforeCleanup: verifyTarget }
}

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

it('旧稿直接同步保留正文、条目身份、空值、顺序、可见性、模板和样式，事务仍比对原记录', async () => {
  const legacy = {
    templateBinding: binding,
    selfEvaluation: { content: '原文' },
    workExperience: {
      items: [{ entryId: 'original', workInfo: '', hidden: false }],
    },
    eduBackground: { items: [] },
    order: ['basics', 'selfEvaluation', 'workExperience', 'eduBackground'],
    visibility: { selfEvaluation: true, workExperience: false },
    font: snapshot.font,
    theme: snapshot.theme,
    spacing: snapshot.spacing,
  }

  seed(id, { data: legacy as unknown as typeof snapshot })

  const result = await syncOfflineResumesToCloud(
    getOfflineResumeById,
    prepareTransferTarget,
    [id],
  )

  const [body] = upload.mock.calls[0]

  expect(body).toMatchObject({
    self_evaluation: legacy.selfEvaluation,
    work_experience: legacy.workExperience,
    edu_background: legacy.eduBackground,
    order: ['basics', 'self_evaluation', 'work_experience', 'edu_background'],
    visibility: { self_evaluation: true, work_experience: false },
    templateBinding: binding,
    font: snapshot.font,
    theme: snapshot.theme,
    spacing: snapshot.spacing,
  })

  expect(body).not.toHaveProperty('selfEvaluation')
  expect(verifyTarget.mock.calls[0][0]).toEqual(body)
  expect(result).toMatchObject([{ id: id, status: 'synced' }])
  expect(await database.get('resumes', id)).toBeUndefined()
})

it.each([
  { selfEvaluation: { content: '旧文字' } },
  { visibility: { selfEvaluation: true, self_evaluation: false } },
  { template_binding: { ...binding, templateVersion: 1 } },
])('两套键的内容冲突时原稿不改动，也不提交上传 %#', async (difference) => {
  const data = { ...snapshot, ...difference }

  seed(id, { data: data as typeof snapshot })

  const result = await syncOfflineResumesToCloud(
    getOfflineResumeById,
    prepareTransferTarget,
    [id],
  )

  expect(upload).not.toHaveBeenCalled()
  expect(result[0]).toMatchObject({ id, status: 'failed' })
  expect(await database.get('resumes', id)).toMatchObject({ data })
})

it('旧模板键保留精确版本，相同的两套正文只上传一次，未选旧稿不补写', async () => {
  const original = { ...binding, templateId: 'classic', templateVersion: 1 }

  const legacy = {
    template_binding: original,
    selfEvaluation: { content: '' },
    self_evaluation: { content: '' },
  }

  seed(id, { data: legacy })
  seed('local-spare', { data: legacy })

  const spare = await database.get('resumes', 'local-spare')

  await expect(
    syncOfflineResumesToCloud(getOfflineResumeById, prepareTransferTarget, [
      id,
    ]),
  ).resolves.toMatchObject([{ id: id, status: 'synced' }])

  expect(upload).toHaveBeenCalledOnce()

  expect(upload.mock.calls[0][0]).toMatchObject({
    templateBinding: original,
    self_evaluation: { content: '' },
  })

  expect(upload.mock.calls[0][0]).not.toHaveProperty('selfEvaluation')
  expect(await database.get('resumes', 'local-spare')).toEqual(spare)

  expect(
    (await getOfflineResumeById('local-spare'))?.data.templateBinding,
  ).toEqual(original)
})

it('更新模板和栏目可见性只替换对应旧键，其他栏目已有的分歧仍保留', async () => {
  const visibility = {
    ...snapshot.visibility,
    selfEvaluation: true,
    self_evaluation: false,
    jobIntent: false,
  }

  const data = {
    ...snapshot,
    visibility,
    template_binding: binding,
    selfEvaluation: { content: '另一份原文' },
  }

  const base = mapSourceToPersistedSnapshot(data)

  const next = {
    ...base,
    templateBinding: { ...binding, templateVersion: 4 },
    visibility: { ...base.visibility, job_intent: true },
  }

  seed(id, { data })
  await edits.updateOfflineResume(id, { base, snapshot: next })

  const stored = (await getOfflineResumeById(id))!.data

  expect(stored).toMatchObject({
    selfEvaluation: data.selfEvaluation,
    self_evaluation: snapshot.self_evaluation,
    visibility: {
      selfEvaluation: true,
      self_evaluation: false,
      job_intent: true,
    },
    templateBinding: next.templateBinding,
  })

  expect(stored).not.toHaveProperty('template_binding')
  expect(stored.visibility).not.toHaveProperty('jobIntent')
})

it.each([true, false])(
  '两个可见性键冲突时不能报告修改成功，原值和版本保留（旧键在前 %s）',
  async (legacyFirst) => {
    const aliases = legacyFirst
      ? { selfEvaluation: true, self_evaluation: false }
      : { self_evaluation: false, selfEvaluation: true }

    const data = {
      ...snapshot,
      visibility: { ...aliases, ...snapshot.visibility },
    }

    seed(id, { data })

    const before = (await getOfflineResumeById(id))!
    const base = mapSourceToPersistedSnapshot(before.data)

    const edited = {
      ...base,
      visibility: {
        ...base.visibility,
        self_evaluation: !base.visibility.self_evaluation,
      },
    }

    await expect(
      edits.updateOfflineResume(id, { base, snapshot: edited }),
    ).rejects.toThrow('栏目显示设置')

    expect(await getOfflineResumeById(id)).toEqual(before)
  },
)

it('字段写入只替换对应旧栏目，不把其他旧正文改成编辑器默认值', async () => {
  const legacy = {
    templateBinding: binding,
    selfEvaluation: { content: '旧值' },
    workExperience: { items: [{ workInfo: '保留' }] },
  }

  seed(id, { data: legacy })

  await edits.updateOfflineResume(id, () => ({
    self_evaluation: { content: '' },
  }))

  const stored = (await getOfflineResumeById(id))!.data

  expect(stored).toMatchObject({
    self_evaluation: { content: '' },
    workExperience: legacy.workExperience,
  })

  expect(stored).not.toHaveProperty('selfEvaluation')
  expect(stored).not.toHaveProperty('work_experience')
})

it('未识别的正文、无效的顺序或可见性不能当作空数据上传', async () => {
  for (const difference of [
    { extraSection: { content: '未知栏目' } },
    { order: [['selfEvaluation']] },
    { visibility: 'selfEvaluation' },
    { visibility: { selfEvaluation: 'false' } },
  ]) {
    const data = { ...snapshot, ...difference }

    seed(id, { data: data as unknown as typeof snapshot })

    await expect(
      syncOfflineResumesToCloud(getOfflineResumeById, prepareTransferTarget, [
        id,
      ]),
    ).resolves.toMatchObject([{ status: 'failed' }])

    expect(await database.get('resumes', id)).toMatchObject({ data })
  }

  expect(upload).not.toHaveBeenCalled()
})

it('子稿先选也依赖父稿的回执，同一父稿只上传一次，失败和生成状态分别处理', async () => {
  const child = 'local-child'
  const grandchild = 'local-grandchild'

  const metadata = {
    keywords: ['前端'],
    changes: [change],
    generatedAt: 'now',
    matchRate: 70,
  }

  seed(id, { data: snapshot })

  seed(child, {
    data: snapshot,
    parent_resume_id: id,
    linked_jd_text: '岗位说明',
    derived_metadata: metadata,
    derived_status: 'ready',
  })

  seed(grandchild, {
    data: snapshot,
    parent_resume_id: child,
    linked_jd_text: '另一个岗位',
    derived_status: 'failed',
  })

  const result = await syncOfflineResumesToCloud(
    getOfflineResumeById,
    prepareTransferTarget,
    [grandchild, child, id, id],
  )

  expect(upload.mock.calls.map((call) => call[1].display_name)).toEqual([
    id,
    child,
    grandchild,
  ])

  expect(upload.mock.calls[1][1]).toMatchObject({
    parent_resume_id: upload.mock.calls[0][3].resumeId,
    linked_jd_text: '岗位说明',
    derived_metadata: metadata,
    derived_status: 'ready',
  })

  expect(upload.mock.calls[2][1]).toMatchObject({
    parent_resume_id: upload.mock.calls[1][3].resumeId,
    linked_jd_text: '另一个岗位',
    derived_status: 'failed',
  })

  expect(result.map((item) => item.status)).toEqual([
    'synced',
    'synced',
    'synced',
  ])

  expect(await database.count('resumes')).toBe(0)
})

it('只传父稿保留未选子稿，换号后不能沿用父稿，原账号能继续上传子稿', async () => {
  const child = 'local-child'

  seed(id, { data: snapshot })
  seed(child, { data: snapshot, parent_resume_id: id, derived_status: 'ready' })

  const original = await database.get('resumes', child)

  const sync = (key: string) =>
    syncOfflineResumesToCloud(getOfflineResumeById, prepareTransferTarget, [
      key,
    ])

  await expect(sync(id)).resolves.toMatchObject([{ id: id, status: 'synced' }])
  expect(await database.get('resumes', child)).toEqual(original)
  session.mockResolvedValue({ id: 'other' })
  await expect(sync(child)).resolves.toMatchObject([{ status: 'failed' }])
  expect(upload).toHaveBeenCalledOnce()
  expect(await database.get('resumes', child)).toEqual(original)
  session.mockResolvedValue({ id: 'u' })

  await expect(sync(child)).resolves.toMatchObject([
    { id: child, status: 'synced' },
  ])

  expect(upload.mock.calls[1][1].parent_resume_id).toBe(
    upload.mock.calls[0][3].resumeId,
  )
})

it('父稿上传结果未知时不把子稿当成独立简历上传，循环关系也不提交', async () => {
  const child = 'local-child'

  seed(id, { data: snapshot })
  seed(child, { data: snapshot, parent_resume_id: id, derived_status: 'ready' })
  upload.mockRejectedValueOnce(new Error('断网'))

  const sync = () =>
    syncOfflineResumesToCloud(getOfflineResumeById, prepareTransferTarget, [
      child,
      id,
    ])

  await expect(sync()).resolves.toMatchObject([
    { status: 'unconfirmed' },
    { status: 'failed' },
  ])

  expect(upload).toHaveBeenCalledOnce()
  expect(upload.mock.calls[0][1].display_name).toBe(id)
  seed(id, { data: snapshot, parent_resume_id: child, derived_status: 'ready' })

  await expect(sync()).resolves.toMatchObject([
    { status: 'failed' },
    { status: 'failed' },
  ])

  expect(upload).toHaveBeenCalledOnce()
  expect(await database.count('resumes')).toBe(2)
})

it('复制检查记录后重新读回冲突或中断不清理原稿，重试只认同一个已确认目标', async () => {
  seed(id, { data: snapshot })

  const sync = () =>
    syncOfflineResumesToCloud(getOfflineResumeById, prepareTransferTarget, [id])

  verifyTarget.mockRejectedValueOnce(new TransferConflict())
  await expect(sync()).resolves.toMatchObject([{ status: 'conflict' }])
  expect(await database.get('resumes', id)).toBeDefined()
  verifyTarget.mockRejectedValueOnce(new Error('断网'))
  await expect(sync()).resolves.toMatchObject([{ status: 'cleanup-pending' }])
  expect(await database.get('resumes', id)).toBeDefined()
  await expect(sync()).resolves.toMatchObject([{ id: id, status: 'synced' }])

  for (const call of upload.mock.calls.slice(1))
    expect(call[3]).toMatchObject({
      requireExisting: true,
      resumeId: upload.mock.calls[0][3].resumeId,
    })
})

it('云端回读期间出现新的检查记录，最终复核失败时保留本地稿', async () => {
  seed(id, { data: snapshot })

  const verifyPreparation = vi.fn(async () => {
    expect(verifyTarget).toHaveBeenCalledOnce()

    throw new Error('本地检查记录已更新')
  })

  const result = await syncOfflineResumesToCloud(
    getOfflineResumeById,
    async (record, owner) => ({
      ...(await prepareTransferTarget(record, owner)),
      verifyPreparation,
    }),
    [id],
  )

  expect(verifyPreparation).toHaveBeenCalledOnce()

  expect(result[0]).toMatchObject({
    status: 'cleanup-pending',
    message: '本地检查记录已更新',
  })

  expect(await database.get('resumes', id)).toBeDefined()
})

it('本地清理事务最后一次关联读取时账号代次已改变，不能发出删除', async () => {
  seed(id, { data: snapshot })

  const row = (await getOfflineResumeById(id))!
  let current = true
  const tx = transaction('resumes')
  const index = tx.store.index('parent_resume_id')
  const remove = vi.spyOn(tx.store, 'delete')

  vi.spyOn(tx.store, 'index').mockReturnValue({
    ...index,
    async getAll(key: string) {
      current = false

      return index.getAll(key)
    },
  })

  transaction.mockReturnValueOnce(tx)

  await expect(
    edits.deleteOfflineResumes({
      source: 'transfer',
      target: resumeDeletionTarget(row),
      snapshot: JSON.stringify(row),
      assertOwner: async () => {},
      assertCurrent: () => {
        if (!current) throw new Error('账号已变更')
      },
    }),
  ).rejects.toThrow('账号已变更')

  expect(remove).not.toHaveBeenCalled()
  expect(await database.get('resumes', id)).toEqual(row)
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

  expect(first).toHaveLength(1)

  expect(first[0]).toMatchObject({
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

  expect(second).toEqual([
    { id, status: 'synced', targetId: target },
    { id: 'missing', status: 'missing' },
  ])

  expect(upload.mock.calls[1][3]).toEqual({
    resumeId: target,
    expectedOwner: 'u',
    requireExisting: false,
    recordInsert: expect.any(Function),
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

    return receipt(target)
  })

  expect(changed[0]).toMatchObject({
    status: 'cleanup-pending',
    message: expect.stringContaining('新修改'),
  })

  expect(
    (await run(async () => receipt({ targetId: 'bad' })))[0],
  ).toMatchObject({
    status: 'unconfirmed',
    message: expect.stringContaining('目标不一致'),
  })

  const switched = await run(async (_, target) => {
    session.mockResolvedValueOnce({ id: 'b' })

    return receipt(target)
  })

  expect(switched[0]).toMatchObject({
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

      return receipt(target)
    },
    async (row, owner) => {
      if (row.resume_id === 'local-failed') throw Error('准备失败')

      return prepareTransferTarget(row, owner)
    },
    names,
  )

  expect(result[0].id).toBe('local-ok')

  expect(result.map((item) => item.status)).toEqual([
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

  expect(result[1]).toMatchObject({
    targetId: upload.mock.calls[0][3].resumeId,
  })

  expect(retry).toMatchObject([{ id: 'local-unknown', status: 'synced' }])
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

      return receipt(target)
    },
    prepareTransferTarget,
    [id, child, spare],
  )

  expect(sent).toEqual([id, spare])

  expect(result[2].id).toBe(spare)

  expect(result.map((item) => item.status)).toEqual([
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

  expect(retry).toMatchObject([
    { id: id, status: 'synced' },
    { id: child, status: 'synced' },
  ])

  expect(result[0]).toMatchObject({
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

  const { targetId } = await prepareOfflineTransfer(id, 'u')

  await storage.updatePreparation(targetId, 'u', (row) => ({
    ...row,
    sourceText: '新文本',
    resolutions: { same: current },
  }))

  const sync = () =>
    syncOfflineResumesToCloud(getOfflineResumeById, prepareTransferTarget, [id])

  upload.mockRejectedValueOnce(new TransferConflict())
  await expect(sync()).resolves.toMatchObject([{ status: 'conflict' }])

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

  await expect(sync()).resolves.toMatchObject([{ status: 'cleanup-pending' }])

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

  await expect(sync()).resolves.toMatchObject([{ id: id, status: 'synced' }])

  expect((await storage.loadPreparation(targetId, 'u')).resolutions).toEqual({
    same: current,
  })
})

it('上传已确认但检查记录写入失败时保留本地稿，重试复用原目标', async () => {
  seed(id, { data: snapshot })

  const result = await migrateOfflineResumesToCloud(
    getOfflineResumeById,
    async (_, target) => receipt(target),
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

  expect(result[0]).toMatchObject({
    status: 'cleanup-pending',
    message: '存储空间不足',
  })

  expect(await getOfflineResumeById(id)).toBeDefined()

  const retry = await syncOfflineResumesToCloud(
    getOfflineResumeById,
    prepareTransferTarget,
    [id],
  )

  expect(retry).toMatchObject([{ id: id, status: 'synced' }])

  expect(result[0]).toMatchObject({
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

it('旧稿派生重试只替换改写栏目的同值旧键，原稿不变，父子同步保留改写证据', async () => {
  const original = {
    ...snapshot,
    selfEvaluation: { content: '原文' },
    template_binding: binding,
  }

  const prepared = {
    mode: 'local' as const,
    operationId: 'test',
    resumeId: id,
    ownerId: null,
    displayName: '主简历',
    description: '',
    snapshot: original,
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
    parentSnapshot: original,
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

  const rewritten = await getOfflineResumeById(copy)

  expect(rewritten?.derived_metadata?.keywords).toEqual(['前端'])
  expect((await getOfflineResumeById(id))?.data).toEqual(original)

  expect(rewritten?.data).toMatchObject({
    self_evaluation: { content: '更新' },
    template_binding: binding,
  })

  expect(rewritten?.data).not.toHaveProperty('selfEvaluation')

  await expect(
    syncOfflineResumesToCloud(getOfflineResumeById, prepareTransferTarget, [
      copy,
    ]),
  ).resolves.toMatchObject([{ status: 'failed' }])

  expect(upload).not.toHaveBeenCalled()
  expect(await getOfflineResumeById(copy)).toBeDefined()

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

  await expect(
    syncOfflineResumesToCloud(getOfflineResumeById, prepareTransferTarget, [
      copy,
      id,
    ]),
  ).resolves.toMatchObject([{ status: 'synced' }, { status: 'synced' }])

  const target = upload.mock.calls[1][3].resumeId

  expect(upload.mock.calls[1][0].self_evaluation).toEqual({ content: '更新' })
  expect(upload.mock.calls[1][0]).not.toHaveProperty('selfEvaluation')

  expect((await storage.loadPreparation(target, 'u')).evidence).toMatchObject([
    { text: '更新', kind: 'ai' },
  ])
})

it('派生前已分歧的自我评价保留旧文，副本仍需核对后才能同步', async () => {
  const original = { ...snapshot, selfEvaluation: { content: '另一份原文' } }

  seed(id, { data: original })

  const draft = await variants.cloneOfflineResumeAsDraft({
    assertCurrent: () => {},
    parentResumeId: id,
    parentSnapshot: original,
    jdText: '岗位',
    keywords: [],
  })

  await variants.applyOfflineVariantChanges(
    draft,
    { keywords: [], matchRate: () => 1, generatedAt: 'now', changes: [change] },
    () => {},
  )

  const result = await syncOfflineResumesToCloud(
    getOfflineResumeById,
    prepareTransferTarget,
    [draft.draftId],
  )

  expect(result[0]).toMatchObject({
    status: 'failed',
    message: expect.stringContaining('新旧字段内容不同'),
  })

  expect(upload).not.toHaveBeenCalled()

  expect((await getOfflineResumeById(draft.draftId))?.data).toEqual({
    ...original,
    self_evaluation: { content: '更新' },
  })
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
