import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { DEFAULT_BASICS } from '@/modules/resume/contracts/schema/form/identity/basic'
import { getTool } from '@/modules/assistant/application/agent/tool-registry'
import { setConfirmHandler } from '@/modules/assistant/flows/confirmation'
import { resolveActiveResumeId } from '@/modules/assistant/flows/active-resume'
import '../queries'
import '../resume'
import '../crud/resume-actions'
import '../crud/create-resume'
import '../crud/version-actions'

const db = vi.hoisted(() => ({
  createResumeHistoryVersion: vi.fn(),
  createResumeSnapshotHash: vi.fn(),
  deleteResumeHistoryVersion: vi.fn(),
  getResumeHistoryResume: vi.fn(),
  readHistoryDeletionSummary: vi.fn(),
  getFrozenVersionForRestore: vi.fn(),
  restoreResumeHistoryVersion: vi.fn(),
  fetchVariantTree: vi.fn(),
  getAtsFromUserId: vi.fn(),
  listResumeHistoryVersionSummaries: vi.fn(),
  createNewResume: vi.fn(),
}))

const access = vi.hoisted(() => ({
  getAccessibleResumeSection: vi.fn(),
  getAccessibleResumeById: vi.fn(),
  listAccessibleResumes: vi.fn(),
  getAccessibleResumeMetadata: vi.fn(),
  readResumeDeletionImpact: vi.fn(),
  deleteResumes: vi.fn(),
  updateAccessibleResumeMeta: vi.fn(),
}))

const app = vi.hoisted(() => ({
  bind: vi.fn(),
  upsertConversation: vi.fn(),
  readCloudResumeRevision: vi.fn(),
  profile: vi.fn(),
  setCurrentResume: vi.fn(),
  clearCurrentResume: vi.fn(),
  listTemplatePage: vi.fn(),
  write: vi.fn(),
  record: vi.fn(),
  ownerId: 'owner',
}))

vi.mock('@/modules/resume/adapters/supabase/form', () => ({
  ...db,
  ...access,
}))

vi.mock('@/modules/template/application/resume-history', () => db)
vi.mock('@/modules/resume/adapters/supabase/deletion', () => access)

vi.mock('@/modules/resume/library/store', () => ({
  default: {
    getState: () => ({
      deleteResumes: access.deleteResumes,
    }),
  },
}))

vi.mock('@/modules/resume/store/current', () => ({
  default: {
    getState: () => ({
      resumeId: 'r',
      clearCurrentResume: app.clearCurrentResume,
    }),
  },
}))

vi.mock('@/modules/resume/adapters/history/commands', () => db)
vi.mock('@/modules/resume/adapters/history/queries/versions', () => db)
vi.mock('@/modules/resume/adapters/history/queries/comparison', () => db)
vi.mock('@/modules/resume/adapters/history/queries/timeline', () => db)
vi.mock('@/modules/resume/adapters/history/snapshot-hash', () => db)
vi.mock('@/modules/resume/domain/snapshot', () => db)
vi.mock('@/modules/optimization/adapters/lineage-service', () => db)
vi.mock('@/modules/optimization/adapters/reports-service', () => db)
vi.mock('@/modules/resume/flows/access', () => access)

vi.mock('@/modules/optimization/adapters/evidence-service', () => ({
  recordAppliedAiEvidence: app.record,
}))

vi.mock('@/modules/assistant/application/conversations-service', () => ({
  updateConversation: app.bind,
}))

vi.mock('@/modules/assistant/store', () => ({
  default: { getState: () => ({ activeConversationId: 'c' }) },
}))

vi.mock('@/modules/assistant/application/conversation-history', () => ({
  getConversations: () => [
    { id: 'c', resumeId: 'r', cloudResumeId: 'r', metadataRevision: 1 },
  ],
  upsertConversation: app.upsertConversation,
}))

vi.mock('@/modules/resume/store', () => ({
  useCurrentResumeStore: { getState: () => ({ ...app, resumeId: 'r' }) },
  useResumeStore: { getState: () => ({ basics: {} }) },
  FORM_DATA_KEYS: ['basics', 'skills'],
  applyResumeFieldToDocument: app.write,
}))

vi.mock('@/modules/identity/store/account', () => ({
  accountIdentity: {
    getState: () => ({ userId: app.ownerId }),
  },
}))

vi.mock('@/modules/identity/store', () => ({
  default: {
    getState: () => ({
      currentUser: { id: app.ownerId },
    }),
  },
}))

vi.mock('@/modules/resume/adapters/supabase/cloud-reads', () => ({
  readCloudResumeRevision: app.readCloudResumeRevision,
}))

vi.mock('@/modules/resume/domain/history/build-snapshot', () => ({
  buildResumeSnapshot: (row: unknown) => row,
  normalizeTags: () => [],
}))

vi.mock('@/modules/template/adapters/source', () => ({
  resumeTemplateSource: { listTemplatePage: app.listTemplatePage },
}))

vi.mock('@/modules/identity/adapters/profile-service', () => ({
  getUserProfile: app.profile,
}))

const run = (name: string, args: Record<string, unknown> = {}) =>
  getTool(name)!.execute(args)

const resume = {
  resume_id: 'r',
  display_name: '当前',
  type: 'default',
  storage: 'cloud',
  updated_at: 't1',
}

const target = { ownerId: 'owner', conversationId: 'c', resumeId: 'r' }

const impact = {
  versions: 1,
  shares: 0,
  comments: 1,
  jobs: 0,
}

beforeEach(() => {
  vi.resetAllMocks()
  app.ownerId = 'owner'

  app.bind.mockImplementation(async (id, { resumeId }) => ({
    id,
    resumeId,
    cloudResumeId: resumeId,
    metadataRevision: 2,
  }))

  app.write.mockResolvedValue({ written: true })
  access.getAccessibleResumeMetadata.mockResolvedValue(resume)

  access.getAccessibleResumeSection.mockResolvedValue({
    basics: DEFAULT_BASICS,
  })

  setConfirmHandler(async () => ({ kind: 'accept' }))
})

afterEach(() => setConfirmHandler(null))

test('列表返回摘要，详情单独读取，空列表与读取失败分别表达', async () => {
  access.listAccessibleResumes
    .mockResolvedValueOnce([resume])
    .mockResolvedValueOnce([])
    .mockRejectedValueOnce(Error('网络异常'))

  expect(await run('list_resumes')).toMatchObject({
    count: 1,
    resumes: [{ resumeId: 'r', name: '当前', storage: 'cloud' }],
  })

  expect(await run('list_resumes')).toMatchObject({ count: 0 })
  expect(await run('list_resumes')).toEqual({ error: '网络异常' })

  access.getAccessibleResumeById
    .mockResolvedValueOnce(resume)
    .mockRejectedValueOnce(Error('forbidden'))

  expect(await run('get_resume_detail', { resumeId: 'r' })).toEqual(resume)

  expect(await run('get_resume_detail', { resumeId: 'r' })).toEqual({
    error: 'forbidden',
  })
})

test('打开简历绑定指定会话，删除当前简历后清理编辑目标', async () => {
  expect(resolveActiveResumeId()).toBe('r')

  const context = { target: { ...target } }

  expect(
    await getTool('open_resume')!.execute({ resumeId: 'other' }, context),
  ).toMatchObject({ ok: true, resumeId: 'other' })

  expect(context.target.resumeId).toBe('other')

  expect(app.upsertConversation).toHaveBeenCalledWith(
    {
      id: 'c',
      resumeId: 'other',
      cloudResumeId: 'other',
      metadataRevision: 2,
    },
    'binding',
  )

  expect(app.bind).toHaveBeenCalledWith('c', {
    kind: 'bind',
    expected: 'r',
    resumeId: 'other',
  })

  access.readResumeDeletionImpact.mockResolvedValue(new Map([['r', impact]]))

  access.deleteResumes.mockResolvedValue(['r'])

  expect(await run('delete_resume', { resumeId: 'r' })).toMatchObject({
    ok: true,
  })

  expect(access.deleteResumes).toHaveBeenCalledWith(['r'])

  expect(app.clearCurrentResume).toHaveBeenCalledOnce()
})

test('读取简历失败时不发起删除确认', async () => {
  const decide = vi.fn()

  setConfirmHandler(decide)

  access.getAccessibleResumeMetadata.mockRejectedValueOnce(
    new Error('读取失败'),
  )

  expect(await run('delete_resume', { resumeId: 'r' })).toMatchObject({
    error: '读取失败',
  })

  expect(access.readResumeDeletionImpact).not.toHaveBeenCalled()
  expect(decide).not.toHaveBeenCalled()
  expect(access.deleteResumes).not.toHaveBeenCalled()
})

test('删除简历等待确认时取消，不执行删除', async () => {
  const controller = new AbortController()

  access.readResumeDeletionImpact.mockResolvedValue(new Map([['r', impact]]))

  setConfirmHandler(async () => {
    controller.abort()

    return { kind: 'accept' }
  })

  await expect(
    getTool('delete_resume')!.execute(
      { resumeId: 'r' },
      { signal: controller.signal },
    ),
  ).resolves.toMatchObject({ cancelled: true })

  expect(access.deleteResumes).not.toHaveBeenCalled()
  expect(app.clearCurrentResume).not.toHaveBeenCalled()
})

test('未返回已删编号时不清空当前简历，也不向助手报告成功', async () => {
  access.readResumeDeletionImpact.mockResolvedValue(new Map([['r', impact]]))
  access.deleteResumes.mockResolvedValue([])

  expect(await run('delete_resume', { resumeId: 'r' })).toMatchObject({
    error: expect.stringContaining('未确认删除'),
  })

  expect(access.deleteResumes).toHaveBeenCalledOnce()
  expect(app.clearCurrentResume).not.toHaveBeenCalled()
})

test('打开简历时无法读取，不切换编辑目标', async () => {
  access.getAccessibleResumeMetadata.mockRejectedValueOnce(Error('无权读取'))

  expect(await run('open_resume', { resumeId: 'r' })).toEqual({
    error: '无权读取',
  })

  expect(app.bind).not.toHaveBeenCalled()
  expect(app.setCurrentResume).not.toHaveBeenCalled()
})

test('创建时仅接受已知非空模块，按原账号写入，未知模板回退默认值', async () => {
  db.createNewResume.mockResolvedValue({ resume_id: 'new' })

  const args = {
    display_name: '  新简历  ',
    description: '说明',
    type: 'unknown',
    sections: { basics: { name: DEFAULT_BASICS.name } },
  }

  expect(getTool('create_resume')!.parameters.properties).not.toHaveProperty(
    'type',
  )

  expect(getTool('open_resume')!.parameters.properties).not.toHaveProperty(
    'type',
  )

  expect(await run('create_resume', args)).toMatchObject({
    ok: true,
    resumeId: 'new',
    opened: true,
    before: '',
  })

  expect(db.createNewResume).toHaveBeenCalledWith(
    expect.any(Function),
    { display_name: '新简历', description: '说明' },
    'default',
    {
      expectedOwner: 'owner',
      sections: { basics: DEFAULT_BASICS },
      operationId: expect.any(String),
    },
  )

  expect(app.setCurrentResume).toHaveBeenCalledWith('new')

  expect(db.createNewResume).toHaveBeenCalledOnce()
})

test('修改元数据以提交时字段原值防止覆盖，不在页面重复读取', async () => {
  const args = {
    resumeId: 'r',
    display_name: ' 新名称 ',
    description: ' 摘要 ',
  }

  access.updateAccessibleResumeMeta.mockRejectedValueOnce(
    new Error('信息已变化'),
  )

  await expect(run('update_resume_meta', args)).rejects.toThrow('信息已变化')
  expect(access.getAccessibleResumeMetadata).toHaveBeenCalledOnce()

  expect(await run('update_resume_meta', args)).toMatchObject({
    ok: true,
    after: expect.stringContaining('新名称'),
  })

  expect(access.updateAccessibleResumeMeta).toHaveBeenCalledWith(
    'r',
    {
      display_name: '新名称',
      description: '摘要',
    },
    resume,
  )
})

test('按目标简历最新正文合并字段，拒绝照片、无效模块与并发修改', async () => {
  const change = (value: unknown, sectionKey = 'basics') =>
    run('update_current_resume_field', { value, sectionKey })

  for (const args of [null, [], { photo: 'x' }])
    expect(await change(args)).toHaveProperty('error')
  expect(await change({}, 'invalid')).toHaveProperty('error')

  app.write.mockRejectedValueOnce(Error('字段已变化'))
  await expect(change({ name: '新名称' })).rejects.toThrow('字段已变化')
  expect(app.record).not.toHaveBeenCalled()

  expect(await change({ name: '新名称' })).toMatchObject({
    ok: true,
    resumeId: 'r',
    sectionKey: 'basics',
  })

  expect(app.write).toHaveBeenCalledWith('r', 'basics', {
    expected: DEFAULT_BASICS,
    next: expect.objectContaining({ name: '新名称' }),
  })

  expect(app.record).toHaveBeenCalledOnce()
})

test('读取旧版条目时提供与改写相同的编号，支持直接修改', async () => {
  const hobbies = { description: '', hobbies: [{ name: '摄影', hidden: true }] }

  access.getAccessibleResumeById.mockResolvedValueOnce({ ...resume, hobbies })
  access.getAccessibleResumeSection.mockResolvedValueOnce({ hobbies })

  const detail = (await run('get_resume_detail', { resumeId: 'r' })) as {
    hobbies: { hobbies: [{ entryId: string }] }
  }

  const id = detail.hobbies.hobbies[0].entryId

  expect(id).toBeTruthy()

  const result = await run('update_current_resume_field', {
    sectionKey: 'hobbies',
    value: { hobbies: [{ entryId: id, name: '户外摄影' }] },
  })

  expect(result).toMatchObject({
    ok: true,
    after: { hobbies: [{ entryId: id, hidden: true, name: '户外摄影' }] },
  })
})

test('助手改写列表保留原条目和隐藏状态，仅给新增项分配编号', async () => {
  const prior = {
    description: '',
    hobbies: [
      { entryId: 'private', name: '摄影', hidden: true },
      { entryId: 'public', name: '旅行' },
    ],
  }

  access.getAccessibleResumeSection.mockResolvedValue({ hobbies: prior })

  const update = (hobbies: unknown[]) =>
    run('update_current_resume_field', {
      sectionKey: 'hobbies',
      value: { hobbies },
    })

  expect(await update([{ name: '街头摄影' }, { name: '旅行' }])).toHaveProperty(
    'error',
  )

  expect(app.write).not.toHaveBeenCalled()

  await update([
    prior.hobbies[1],
    { entryId: 'private', name: '街头摄影' },
    { name: '跑步' },
  ])

  expect(app.write).toHaveBeenCalledWith('r', 'hobbies', {
    expected: prior,
    next: {
      description: '',
      hobbies: [
        prior.hobbies[1],
        { entryId: 'private', name: '街头摄影', hidden: true },
        { entryId: expect.any(String), name: '跑步' },
      ],
    },
  })
})

test('历史版本保存记录基线和摘要，恢复可选择是否自动备份', async () => {
  db.getResumeHistoryResume.mockResolvedValue({ updated_at: 't1' })
  db.createResumeSnapshotHash.mockResolvedValue('hash')
  db.createResumeHistoryVersion.mockResolvedValue({ version_no: 3 })

  expect(
    await run('save_current_resume_version', {
      versionName: '投递版',
      description: '说明',
    }),
  ).toMatchObject({ ok: true, versionNo: 3 })

  expect(db.createResumeHistoryVersion).toHaveBeenCalledWith(
    expect.objectContaining({
      resume_id: 'r',
      base_updated_at: 't1',
      content_hash: 'hash',
      operation_id: expect.any(String),
      version_name: '投递版',
    }),
    expect.any(Function),
  )

  const frozen = { version_no: 2, id: 2 }

  db.getFrozenVersionForRestore.mockResolvedValue(frozen)
  db.restoreResumeHistoryVersion.mockResolvedValue({ status: 'replayed' })
  app.readCloudResumeRevision.mockResolvedValue({ updated_at: 't2' })

  for (const backup of [true, false]) {
    expect(
      await run('restore_current_resume_version', { versionId: 2, backup }),
    ).toMatchObject({ restoredFrom: 2 })

    expect(db.restoreResumeHistoryVersion).toHaveBeenLastCalledWith(
      expect.objectContaining({
        currentUpdatedAt: backup ? 't1' : 't2',
        strategy: backup ? 'with_backup' : 'without_backup',
        ownerId: 'owner',
        operationId: expect.any(String),
        targetVersion: frozen,
      }),
      expect.any(Function),
    )
  }

  const deletion = {
    name: '投递版',
    resumeName: '当前',
    revision: 'version-t2',
    events: [],
    ownerId: 'owner',
    resumeId: 'r',
    versionNo: 2,
    versionId: 2,
  }

  db.readHistoryDeletionSummary.mockResolvedValue(deletion)

  expect(await run('delete_resume_version', { versionId: '2' })).toMatchObject({
    ok: true,
    versionId: 2,
  })

  expect(db.readHistoryDeletionSummary).toHaveBeenCalledWith(2)
  expect(db.deleteResumeHistoryVersion).toHaveBeenCalledWith(deletion)
})

test('拒绝删除属于其他账户的历史版本', async () => {
  db.readHistoryDeletionSummary.mockRejectedValueOnce(
    new Error('未找到该历史版本'),
  )

  const decide = vi.fn()

  setConfirmHandler(decide)

  await expect(
    getTool('delete_resume_version')!.execute({ versionId: 2 }, { target }),
  ).rejects.toThrow('未找到该历史版本')

  expect(decide).not.toHaveBeenCalled()
  expect(db.deleteResumeHistoryVersion).not.toHaveBeenCalled()
})

test('恢复尚未确认时保留操作号，不向服务端确认已处理', async () => {
  db.getFrozenVersionForRestore.mockResolvedValue({
    id: 2,
    version_no: 2,
    updated_at: 'version-t2',
  })

  app.readCloudResumeRevision.mockResolvedValue({ updated_at: 't2' })

  db.restoreResumeHistoryVersion.mockResolvedValue({
    status: 'unconfirmed',
    error: Error('恢复待核实'),
  })

  await expect(
    run('restore_current_resume_version', { versionId: 2, backup: false }),
  ).rejects.toThrow('恢复待核实')

  expect(db.restoreResumeHistoryVersion.mock.calls[0][0]).toMatchObject({
    ownerId: 'owner',
    operationId: expect.any(String),
    resumeId: 'r',
    currentUpdatedAt: 't2',
  })
})

test.each([
  'get_ats',
  'get_variant_tree',
  'list_resume_versions',
  'save_current_resume_version',
  'restore_current_resume_version',
])('%s 拦截本地简历的云端操作', async (name) => {
  expect(
    await getTool(name)!.execute(
      { resumeId: 'local-example' },
      { target: { ...target, resumeId: 'local-example' } },
    ),
  ).toMatchObject({ error: expect.stringContaining('本地') })
})

test('账号资料、评估记录、派生树、模板与历史只返回所请求的数据', async () => {
  app.profile
    .mockResolvedValueOnce({ full_name: '示例' })
    .mockRejectedValueOnce(Error('内部详情'))

  expect(await run('get_user_profile')).toEqual({ full_name: '示例' })
  expect(await run('get_user_profile')).toEqual({ error: '读取用户资料失败' })
  expect(await run('get_current_time')).toHaveProperty('now')

  db.getAtsFromUserId
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([{ score: 50 }])

  expect(await run('get_ats')).toHaveProperty('message')

  expect(await run('get_ats', { resumeId: 'r' })).toMatchObject({
    count: 1,
    records: [{ score: 50 }],
  })

  db.fetchVariantTree.mockResolvedValue({ root: 'r' })

  expect(await run('get_variant_tree', { resumeId: 'r' })).toEqual({
    root: 'r',
  })

  app.listTemplatePage.mockResolvedValue({
    items: [{ templateId: 't', currentVersion: 2, name: '名称' }],
    nextOffset: 21,
  })

  expect(await run('list_templates', { offset: 20 })).toEqual({
    count: 1,
    templates: [{ id: 't', name: '名称', version: 2 }],
    nextOffset: 21,
  })

  expect(app.listTemplatePage).toHaveBeenCalledWith({ offset: 20 })
  db.listResumeHistoryVersionSummaries.mockResolvedValue([{ version_no: 1 }])

  expect(await run('list_resume_versions')).toMatchObject({
    count: 1,
    versions: [{ version_no: 1 }],
  })
})

test.each([
  {
    hobbies: {
      hobbies: [
        { entryId: 'same', name: '骑行' },
        { entryId: 'same', name: '远足' },
      ],
    },
  },
  { skill_specialty: { skills: ['TypeScript'] } },
  { skill_specialty: { skills: 'TS' } },
  { basics: { photo: null } },
  { basics: { unknownName: '未识别' } },
  { user_id: '禁止伪造归属' },
  { unknownSection: {} },
])('新建拒绝非法栏目 %j，不发起确认或写入', async (sections) => {
  const decide = vi.fn()

  setConfirmHandler(decide)

  expect(
    await run('create_resume', { display_name: '测试', sections }),
  ).toHaveProperty('error')

  expect(decide).not.toHaveBeenCalled()
  expect(db.createNewResume).not.toHaveBeenCalled()
})

test.each([{ display_name: 42 }, { display_name: '简历', description: {} }])(
  '拒绝非文本名称或描述 %j',
  async (args) => {
    const decide = vi.fn()

    setConfirmHandler(decide)
    expect(await run('create_resume', args)).toHaveProperty('error')
    expect(decide).not.toHaveBeenCalled()
  },
)

test('确定的创建错误原样返回，下一次独立确认使用新编号', async () => {
  const args = { display_name: '新简历' }

  db.createNewResume.mockRejectedValueOnce(Error('默认模板无法加载'))
  await expect(run('create_resume', args)).rejects.toThrow('默认模板无法加载')

  const id = db.createNewResume.mock.calls[0][3].operationId

  db.createNewResume.mockResolvedValueOnce({ resume_id: 'another' })
  await run('create_resume', args)
  expect(db.createNewResume.mock.calls[1][3].operationId).not.toBe(id)
})
