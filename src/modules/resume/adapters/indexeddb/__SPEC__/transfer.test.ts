// @vitest-environment jsdom
import { afterEach, it, expect, vi } from 'vitest'
import {
  binding,
  cloud,
  database,
  setUser,
  toast,
  upload,
  seed,
  transaction,
} from './memory-database'
import { preparationDatabase } from '@/lib/data/preparation-database'
import { prepareTransferTarget } from '@/modules/optimization/adapters/transfer-service'
import { syncOfflineResumesToCloud } from '@/modules/resume/adapters/migration'
import * as access from '@/modules/resume/flows/access'
import * as storage from '@/modules/optimization/adapters/preparation/storage'
import {
  evidencePath,
  recordAppliedAiEvidence,
} from '@/modules/optimization/adapters/evidence-service'
import { buildResumeSnapshot } from '@/modules/resume/domain/history/build-snapshot'
import { mapSourceToPersistedSnapshot } from '../../../domain/snapshot'
import { getOfflineResumeById } from '@/modules/resume/library/adapters/local-documents'
import * as edits from '../mutations'
import * as variants from '../variants'
import { getDashboardOfflineResumes } from '../dashboard'
import {
  getOfflineResumeLibraryIndex,
  getOrderedOfflineResumeIds,
} from '../library-index'
import { LEGACY_STORAGE_KEY, readLegacyLocalAppearance } from '../appearance'

const id = 'local-test'

function removeLocal(id: string) {
  return edits.deleteOfflineResumes([id])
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
  expect(result).toMatchObject([{ id: id, status: 'synced' }])
  expect(await database.get('resumes', id)).toBeUndefined()
})

it('正文、可见性、模板新旧键不一致时按当前稿同步，旧别名不上传', async () => {
  seed(id, {
    data: {
      ...snapshot,
      selfEvaluation: { content: '旧文字' },
      visibility: {
        ...snapshot.visibility,
        self_evaluation: false,
        selfEvaluation: true,
      },
      template_binding: { ...binding, templateVersion: 1 },
    } as typeof snapshot,
  })

  const result = await syncOfflineResumesToCloud(
    getOfflineResumeById,
    prepareTransferTarget,
    [id],
  )

  expect(result[0]).toMatchObject({ id, status: 'synced' })

  const [body] = upload.mock.calls[0]

  expect(body).toMatchObject({
    self_evaluation: snapshot.self_evaluation,
    visibility: { self_evaluation: false },
    templateBinding: binding,
  })

  expect(body).not.toHaveProperty('selfEvaluation')
  expect(body.visibility).not.toHaveProperty('selfEvaluation')
  expect(body).not.toHaveProperty('template_binding')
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

it('保存完整快照优先保留新键，移除原来重复的正文、模板和可见性字段', async () => {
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

  await edits.updateOfflineResume(id, {
    expectedUpdatedAt: (await getOfflineResumeById(id))!.updated_at,
    snapshot: next,
  })

  const stored = (await getOfflineResumeById(id))!.data

  expect(stored).toMatchObject({
    self_evaluation: snapshot.self_evaluation,
    visibility: {
      self_evaluation: false,
      job_intent: true,
    },
    templateBinding: next.templateBinding,
  })

  expect(stored).not.toHaveProperty('selfEvaluation')
  expect(stored.visibility).not.toHaveProperty('selfEvaluation')
  expect(stored).not.toHaveProperty('template_binding')
  expect(stored.visibility).not.toHaveProperty('jobIntent')
})

it.each([true, false])(
  '可见性新键优先且允许重新编辑保存（旧键在前 %s）',
  async (legacyFirst) => {
    const aliases = legacyFirst
      ? { selfEvaluation: true, self_evaluation: false }
      : { self_evaluation: false, selfEvaluation: true }

    const data = {
      ...snapshot,
      visibility: { ...snapshot.visibility, ...aliases },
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

    expect(base.visibility.self_evaluation).toBe(false)

    await edits.updateOfflineResume(id, {
      expectedUpdatedAt: before.updated_at,
      snapshot: edited,
    })

    const stored = (await getOfflineResumeById(id))!

    expect(stored.data.visibility).toEqual(edited.visibility)
    expect(stored.updated_at).not.toEqual(before.updated_at)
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
  setUser('other')
  await expect(sync(child)).resolves.toMatchObject([{ status: 'failed' }])
  expect(upload).toHaveBeenCalledOnce()
  expect(await database.get('resumes', child)).toEqual(original)
  setUser('u')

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
    { status: 'failed' },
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

it('复制检查记录失败时保留原稿，重试核对同一编号并只清理一次', async () => {
  seed(id, { data: snapshot })

  const copyPreparation = vi.fn(async () => {
    throw new Error('检查记录写入失败')
  })

  const result = await syncOfflineResumesToCloud(
    getOfflineResumeById,
    async (record, owner) => ({
      ...(await prepareTransferTarget(record, owner)),
      copyPreparation,
    }),
    [id],
  )

  expect(copyPreparation).toHaveBeenCalledOnce()

  expect(result[0]).toMatchObject({
    status: 'cleanup-pending',
    message: '检查记录写入失败',
  })

  expect(await database.get('resumes', id)).toBeDefined()

  await expect(
    syncOfflineResumesToCloud(getOfflineResumeById, prepareTransferTarget, [
      id,
    ]),
  ).resolves.toMatchObject([{ id, status: 'synced' }])

  expect(upload.mock.calls[1][3]).toMatchObject({
    resumeId: upload.mock.calls[0][3].resumeId,
  })
})

it('旧版上传后未清理的本地稿复用原编号，本地已改过的另存一份', async () => {
  const targetId = crypto.randomUUID()
  const db = await preparationDatabase()
  const key = 'migration:account:u:' + id

  seed(id, { data: snapshot })

  const row = (await getOfflineResumeById(id))!
  const { templateBinding, ...content } = row.data

  cloud.getResumeById.mockResolvedValue({
    ...content,
    template_binding: templateBinding,
    display_name: id,
  })

  await db.put('drafts', { targetId, copied: true }, key)
  expect((await prepareTransferTarget(row, 'u')).targetId).toBe(targetId)
  expect((await prepareTransferTarget(row, 'u')).targetId).toBe(targetId)
  expect(cloud.getResumeById).toHaveBeenCalledOnce()

  const [target, selector] = cloud.getResumeById.mock.calls[0]

  expect(target).toBe(targetId)

  expect(selector.split(',').sort()).toEqual(
    [
      ...Object.keys(content),
      'template_binding',
      'display_name',
      'description',
      'linked_jd_text',
    ].sort(),
  )

  await db.put('drafts', targetId, key)

  const changed = {
    ...row,
    data: { ...row.data, self_evaluation: { content: '新内容' } },
  }

  expect((await prepareTransferTarget(changed, 'u')).targetId).not.toBe(
    targetId,
  )
})

it('失败后继续编辑再同步使用新编号，成功后才移除本地副本，游客和本人来源随同转移', async () => {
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
    status: 'failed',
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

  const nextTarget = upload.mock.calls[1][3].resumeId

  expect(nextTarget).not.toBe(target)

  expect(second).toEqual([
    { id, status: 'synced', targetId: nextTarget },
    { id: 'missing', status: 'missing' },
  ])

  expect(upload.mock.calls[1][0].self_evaluation.content).toBe('新内容')
  expect(await getOfflineResumeById(id)).toBeUndefined()

  const migrated = await storage.loadPreparation(nextTarget, 'u')

  expect(migrated.sourceText).toBe('u')
  expect(Object.keys(migrated.resolutions).sort()).toEqual(['guest', 'u'])
})

it('上传期间本地内容改变时保留原稿', async () => {
  seed(id, { data: snapshot })

  const run = () =>
    syncOfflineResumesToCloud(getOfflineResumeById, prepareTransferTarget, [id])

  upload.mockImplementationOnce(async (_d, _m, _t, { resumeId }) => {
    await edits.updateOfflineResumeMeta(
      id,
      { display_name: '新名称' },
      { display_name: id },
    )

    return { resume_id: resumeId }
  })

  expect((await run())[0]).toMatchObject({
    status: 'cleanup-pending',
    message: expect.stringContaining('新修改'),
  })

  expect((await getOfflineResumeById(id))?.display_name).toBe('新名称')
})

it('删除本地父稿后子稿可以单独同步，撤销删除会恢复关联', async () => {
  seed(id, { data: snapshot })

  seed('local-child', {
    data: snapshot,
    parent_resume_id: id,
    derived_status: 'ready',
  })

  const [removed] = await removeLocal(id)

  expect(await getOfflineResumeById(id)).toBeUndefined()

  expect(await getOfflineResumeById('local-child')).toMatchObject({
    data: snapshot,
    parent_resume_id: null,
  })

  await edits.undoOfflineDeletion(removed)
  expect((await getOfflineResumeById('local-child'))?.parent_resume_id).toBe(id)

  await removeLocal(id)

  await expect(
    syncOfflineResumesToCloud(getOfflineResumeById, prepareTransferTarget, [
      'local-child',
    ]),
  ).resolves.toMatchObject([{ status: 'synced' }])

  expect(upload.mock.calls[0][1].parent_resume_id).toBeNull()
})

it('上传失败不修改目标检查记录，成功后保留目标较新的核对结果', async () => {
  seed(id, { data: snapshot })

  const original = { signature: 'local', reason: '旧确认' }
  const current = { signature: 'cloud', reason: '最新确认' }

  await storage.updatePreparation(id, 'u', (row) => ({
    ...row,
    sourceText: '旧文本',
    resolutions: { same: original, onlyLocal: original },
  }))

  const { targetId } = await prepareTransferTarget(
    (await getOfflineResumeById(id))!,
    'u',
  )

  await storage.updatePreparation(targetId, 'u', (row) => ({
    ...row,
    sourceText: '新文本',
    resolutions: { same: current },
  }))

  const sync = () =>
    syncOfflineResumesToCloud(getOfflineResumeById, prepareTransferTarget, [id])

  upload.mockRejectedValueOnce(new Error('上传失败'))
  await expect(sync()).resolves.toMatchObject([{ status: 'failed' }])

  expect(await storage.loadPreparation(targetId, 'u')).toEqual({
    sourceText: '新文本',
    resolutions: { same: current },
    evidence: [],
  })

  expect(await getOfflineResumeById(id)).toBeDefined()

  await expect(sync()).resolves.toMatchObject([{ status: 'synced' }])

  expect(await storage.loadPreparation(targetId, 'u')).toMatchObject({
    sourceText: '新文本',
    resolutions: { same: current, onlyLocal: original },
  })
})

it('未选择简历时不上传，登录过期时也不改动本地副本', async () => {
  seed(id)

  await syncOfflineResumesToCloud(
    getOfflineResumeById,
    prepareTransferTarget,
    [],
  )

  setUser(null)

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
  setUser(null)

  expect(await access.listAccessibleResumes()).toMatchObject([
    { storage: 'local' },
  ])

  expect(cloud.getResumeSummaries).not.toHaveBeenCalled()

  setUser('u')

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

  const change = { display_name: '新名称', description: '描述' }
  const original = { display_name: id, description: '' }

  await access.updateAccessibleResumeMeta(id, change, original)

  await expect(
    access.updateAccessibleResumeMeta(id, { display_name: '覆盖' }, original),
  ).rejects.toThrow('简历信息已变化')

  expect(await access.getAccessibleResumeMetadata(id)).toMatchObject({
    display_name: '新名称',
  })

  await removeLocal(id)

  await expect(
    access.updateAccessibleResumeMeta(id, change, original),
  ).rejects.toMatchObject({ code: 'RESUME_NOT_FOUND' })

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

  await access.updateAccessibleResumeMeta('cloud', change, original)

  expect(cloud.updateResumeLibraryMeta).toHaveBeenCalledExactlyOnceWith(
    'cloud',
    change,
    original,
  )
})

function writeVariant(original: typeof snapshot) {
  return variants.saveOfflineVariant(
    {
      parent_resume_id: id,
      display_name: '岗位版',
      description: '',
      linked_jd_text: '岗位',
      derived_status: 'ready',
      derived_metadata: {
        keywords: ['前端'],
        changes: [change],
        matchRate: 1,
        generatedAt: 'now',
      },
      snapshot: { ...original, self_evaluation: { content: '更新' } },
    },
    () => {},
  )
}

it('旧稿派生只替换改写栏目的同值旧键，原稿不变，父子同步保留改写证据', async () => {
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

  const { draftId: copy } = await writeVariant(original)

  const rewritten = await getOfflineResumeById(copy)

  expect(rewritten?.derived_metadata?.keywords).toEqual(['前端'])
  expect((await getOfflineResumeById(id))?.data).toEqual(original)

  expect(rewritten?.data).toMatchObject({
    self_evaluation: { content: '更新' },
    templateBinding: binding,
  })

  expect(rewritten?.data).not.toHaveProperty('selfEvaluation')

  await expect(
    syncOfflineResumesToCloud(getOfflineResumeById, prepareTransferTarget, [
      copy,
    ]),
  ).resolves.toMatchObject([{ status: 'failed' }])

  expect(upload).not.toHaveBeenCalled()
  expect(await getOfflineResumeById(copy)).toBeDefined()

  const [removed] = await removeLocal(id)

  await edits.undoOfflineDeletion(removed)

  const restored = await getOfflineResumeById(id)

  expect(restored).toEqual(parent)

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

it('新旧字段有差异时，父稿和副本分别同步各自的新值', async () => {
  const original = { ...snapshot, selfEvaluation: { content: '另一份原文' } }

  seed(id, { data: original })

  const draft = await writeVariant(original)

  const result = await syncOfflineResumesToCloud(
    getOfflineResumeById,
    prepareTransferTarget,
    [id, draft.draftId],
  )

  expect(result).toMatchObject([{ status: 'synced' }, { status: 'synced' }])

  expect(upload.mock.calls[0][0]).toMatchObject({
    self_evaluation: { content: '原文' },
  })

  expect(upload.mock.calls.at(-1)?.[0]).toMatchObject({
    self_evaluation: { content: '更新' },
  })

  expect(upload.mock.calls.at(-1)?.[0]).not.toHaveProperty('selfEvaluation')
})

it('单次来源写失败不影响正文，下次只更新对应条目的提示并清理过期确认', async () => {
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
  expect((await storage.loadPreparation(id, 'u')).evidence).toEqual([])

  await recordAppliedAiEvidence(id, 'u', 'work_experience', {
    items: [{ entryId: 'a', workInfo: '最终正文' }],
  })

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
  expect((await getOfflineResumeLibraryIndex('abc')).all).toEqual(['local-a'])
  await database.clear('resumes')
  seed(id, { updated_at: '', created_at: '' })
  expect((await getDashboardOfflineResumes()).items[0].resume_id).toBe(id)
  localStorage.setItem(LEGACY_STORAGE_KEY, 'broken')
  expect(readLegacyLocalAppearance()).toBeNull()
  localStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify({ state: snapshot }))
  expect(readLegacyLocalAppearance()).toMatchObject({ font: snapshot.font })
})

it.each([true, false])(
  '批量删除父子稿仅返回实际备份，撤销保留父子关系，子稿在前 %s',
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

    const backups = await edits.deleteOfflineResumes([...ids, 'local-missing'])

    expect(backups.map((item) => item.resume_id)).toEqual(ids)
    expect(await getOfflineResumeById(id)).toBeUndefined()
    expect(await getOfflineResumeById(child)).toBeUndefined()
    expect(await getOfflineResumeById(spare)).toBeUndefined()
    await Promise.all(backups.map(edits.undoOfflineDeletion))
    expect((await getOfflineResumeById(child))?.parent_resume_id).toBe(id)
  },
)

it('离线写只核对打开时的更新时间，拒绝覆盖外部改动，不在客户端合并正文', async () => {
  seed(id, { data: snapshot })

  const before = (await getOfflineResumeById(id))!
  const expectedUpdatedAt = before.updated_at

  const next = await edits.updateOfflineResume(id, {
    expectedUpdatedAt,
    snapshot: { ...snapshot, self_evaluation: { content: '已保存' } },
  })

  await expect(
    edits.updateOfflineResume(id, { expectedUpdatedAt, snapshot }),
  ).rejects.toThrow('已更新')

  expect((await getOfflineResumeById(id))!.data.self_evaluation?.content).toBe(
    '已保存',
  )

  await edits.updateOfflineResume(id, { expectedUpdatedAt: next, snapshot })
})
