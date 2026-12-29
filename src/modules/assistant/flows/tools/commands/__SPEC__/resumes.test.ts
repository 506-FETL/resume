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
  acknowledgeResumeRestores: vi.fn(),
  prepareHistoryVersionDeletion: vi.fn(),
  getFrozenVersionForRestore: vi.fn(),
  restoreResumeHistoryVersion: vi.fn(),
  fetchVariantTree: vi.fn(),
  getAtsFromUserId: vi.fn(),
  listResumeHistoryVersionSummaries: vi.fn(),
  createNewResume: vi.fn(),
  findPreparedCloudResume: vi.fn(),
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
  revision: 1,
}))

vi.mock('@/modules/resume/adapters/supabase/form', () => ({
  ...db,
  ...access,
}))

vi.mock('@/modules/resume/adapters/supabase/create-snapshot', () => db)
vi.mock('@/modules/template/application/resume-history', () => db)
vi.mock('@/modules/resume/adapters/supabase/deletion', () => access)

vi.mock('@/modules/resume/library/store', () => ({
  default: {
    getState: () => ({
      libraryGeneration: 1,
      libraryAccountId: 'owner',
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
  default: {
    getState: () => ({
      activeConversationId: 'c',
      conversations: [
        { id: 'c', resumeId: 'r', cloudResumeId: 'r', metadataRevision: 1 },
      ],
      upsertConversation: app.upsertConversation,
    }),
  },
}))

vi.mock('@/modules/resume/store', () => ({
  useCurrentResumeStore: { getState: () => ({ ...app, resumeId: 'r' }) },
  useResumeStore: { getState: () => ({ basics: {} }) },
  FORM_DATA_KEYS: ['basics', 'skills'],
  applyResumeFieldToDocument: app.write,
}))

vi.mock('@/modules/identity/store', () => ({
  default: {
    getState: () => ({
      currentUser: { id: 'owner' },
      accountRevision: app.revision,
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
  revision: 'i1',
  versions: 1,
  shares: 0,
  comments: 1,
  jobs: 0,
  dependent: false,
}

beforeEach(() => {
  vi.resetAllMocks()
  app.revision = 1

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

  access.deleteResumes.mockResolvedValue({
    removed: ['r'],
    busy: [],
    unavailable: [],
    changed: [],
  })

  expect(await run('delete_resume', { resumeId: 'r' })).toMatchObject({
    ok: true,
  })

  expect(access.deleteResumes).toHaveBeenCalledWith([
    { id: 'r', revision: 't1', impact },
  ])

  expect(app.clearCurrentResume).toHaveBeenCalledOnce()
})

test('读取简历失败、编号不符或无时间基线时不发起删除确认', async () => {
  const decide = vi.fn()

  setConfirmHandler(decide)

  access.getAccessibleResumeMetadata
    .mockRejectedValueOnce(new Error('读取失败'))
    .mockResolvedValueOnce({ ...resume, resume_id: 'other' })
    .mockResolvedValueOnce({ ...resume, updated_at: null })

  for (const error of ['读取失败', '无法核对简历版本', '无法核对简历版本']) {
    expect(await run('delete_resume', { resumeId: 'r' })).toMatchObject({
      error: expect.stringContaining(error),
    })
  }

  expect(access.readResumeDeletionImpact).not.toHaveBeenCalled()
  expect(decide).not.toHaveBeenCalled()
  expect(access.deleteResumes).not.toHaveBeenCalled()
})

test.each(['读取简历', '核对影响', '等待确认'])(
  '删除简历在%s时切换账号，停止后续操作',
  async (stage) => {
    access.getAccessibleResumeMetadata.mockImplementation(async () => {
      if (stage === '读取简历') app.revision++

      return resume
    })

    access.readResumeDeletionImpact.mockImplementation(async () => {
      if (stage === '核对影响') app.revision++

      return new Map([['r', impact]])
    })

    const confirm = vi.fn(async () => {
      if (stage === '等待确认') app.revision++

      return { kind: 'accept' as const }
    })

    setConfirmHandler(confirm)

    expect(await run('delete_resume', { resumeId: 'r' })).toMatchObject({
      cancelled: true,
    })

    expect(access.readResumeDeletionImpact).toHaveBeenCalledTimes(
      stage === '读取简历' ? 0 : 1,
    )

    expect(confirm).toHaveBeenCalledTimes(stage === '等待确认' ? 1 : 0)
    expect(access.deleteResumes).not.toHaveBeenCalled()
    expect(app.clearCurrentResume).not.toHaveBeenCalled()
  },
)

test.each([
  ['changed', '重新确认删除'],
  ['busy', '正在更新'],
  ['unavailable', '暂不可删除'],
  ['unknown', '删除结果未知'],
])(
  '删除回执为 %s 时保留当前简历，不向助手报告成功',
  async (status, message) => {
    access.readResumeDeletionImpact.mockResolvedValue(new Map([['r', impact]]))

    access.deleteResumes.mockResolvedValue({
      removed: [],
      changed: [],
      busy: [],
      unavailable: [],
      [status]: ['r'],
    })

    const result = await run('delete_resume', { resumeId: 'r' })

    expect(result).toMatchObject({ error: expect.stringContaining(message) })

    if (status === 'changed') expect(result).toMatchObject({ conflict: true })

    expect(access.deleteResumes).toHaveBeenCalledOnce()
    expect(app.clearCurrentResume).not.toHaveBeenCalled()
  },
)

test('打开简历时无法读取或上下文已跨账号，不切换编辑目标', async () => {
  access.getAccessibleResumeMetadata.mockRejectedValueOnce(Error('无权读取'))

  expect(await run('open_resume', { resumeId: 'r' })).toEqual({
    error: '无权读取',
  })

  expect(
    await getTool('open_resume')!.execute(
      { resumeId: 'r' },
      { target: { ...target, ownerId: 'other' } },
    ),
  ).toMatchObject({ cancelled: true })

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

  expect(app.setCurrentResume).toHaveBeenCalledWith('new', 'default')

  setConfirmHandler(async () => {
    app.revision++

    return { kind: 'accept' }
  })

  await expect(run('create_resume', args)).rejects.toThrow(/账号/)
  expect(db.createNewResume).toHaveBeenCalledOnce()
})

test('修改元数据在确认后重新读取，冲突时拒绝覆盖', async () => {
  const args = {
    resumeId: 'r',
    display_name: ' 新名称 ',
    description: ' 摘要 ',
  }

  access.getAccessibleResumeMetadata
    .mockResolvedValueOnce(resume)
    .mockResolvedValueOnce({ ...resume, display_name: '他人修改' })

  expect(await run('update_resume_meta', args)).toMatchObject({
    conflict: true,
  })

  expect(access.updateAccessibleResumeMeta).not.toHaveBeenCalled()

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

  access.getAccessibleResumeSection
    .mockResolvedValueOnce({ basics: DEFAULT_BASICS })
    .mockResolvedValueOnce({ basics: { ...DEFAULT_BASICS, name: '外部修改' } })

  expect(await change({ name: '新名称' })).toMatchObject({ conflict: true })
  expect(app.write).not.toHaveBeenCalled()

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
      version_name: '投递版',
    }),
    expect.any(Function),
  )

  const frozen = { version_no: 2, id: 2, updated_at: 'version-t2' }

  db.getFrozenVersionForRestore.mockResolvedValue(frozen)
  db.restoreResumeHistoryVersion.mockResolvedValue({ status: 'replayed' })
  db.acknowledgeResumeRestores.mockResolvedValue(undefined)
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

    const operationId =
      db.restoreResumeHistoryVersion.mock.lastCall![0].operationId

    expect(db.acknowledgeResumeRestores).toHaveBeenLastCalledWith(
      'owner',
      'r',
      [operationId],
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

  db.prepareHistoryVersionDeletion.mockResolvedValue(deletion)

  expect(await run('delete_resume_version', { versionId: '2' })).toMatchObject({
    ok: true,
    versionId: 2,
  })

  expect(db.prepareHistoryVersionDeletion).toHaveBeenCalledWith(2)
  expect(db.deleteResumeHistoryVersion).toHaveBeenCalledWith(deletion)
})

test('保存历史等待确认期间账号已切换，禁止读写其他账号的历史', async () => {
  setConfirmHandler(async () => {
    app.revision++

    return { kind: 'accept' }
  })

  await expect(run('save_current_resume_version')).rejects.toThrow('账号已切换')
  expect(db.getResumeHistoryResume).not.toHaveBeenCalled()
  expect(db.createResumeHistoryVersion).not.toHaveBeenCalled()
})

test('删除历史版本时拒绝其他账号的上下文、预检和已过期确认', async () => {
  const remove = getTool('delete_resume_version')!.execute
  const args = { versionId: 2 }
  const other = { target: { ...target, ownerId: 'other' } }

  expect(await remove(args, other)).toMatchObject({
    error: expect.stringContaining('账号已切换'),
  })

  expect(db.prepareHistoryVersionDeletion).not.toHaveBeenCalled()
  db.prepareHistoryVersionDeletion.mockResolvedValueOnce({ ownerId: 'other' })

  const confirm = vi.fn(async () => {
    app.revision++

    return { kind: 'accept' as const }
  })

  setConfirmHandler(confirm)

  expect(await remove(args)).toMatchObject({
    error: expect.stringContaining('账号已切换'),
  })

  expect(confirm).not.toHaveBeenCalled()

  db.prepareHistoryVersionDeletion.mockResolvedValueOnce({
    ownerId: 'owner',
    resumeId: 'r',
    versionNo: 2,
    versionId: 2,
    name: '初稿',
    resumeName: '当前',
    revision: 't1',
    events: [],
  })

  expect(await remove(args)).toEqual({ error: '账号已切换，请重新确认。' })
  expect(confirm).toHaveBeenCalledOnce()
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

  expect(db.acknowledgeResumeRestores).not.toHaveBeenCalled()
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
    .mockResolvedValueOnce(null)
    .mockRejectedValueOnce(Error('网络异常'))

  expect(await run('get_user_profile')).toHaveProperty('message')
  expect(await run('get_user_profile')).toHaveProperty('error')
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

test.each(['读失败', '尚未提交'])(
  '创建丢回执且首查%s，下次确认只核实原目标，之后可以主动另建',
  async (reason) => {
    const pending = new Map<string, string>()

    vi.stubGlobal('localStorage', {
      getItem: (k: string) => pending.get(k) ?? null,
      setItem: (k: string, v: string) => pending.set(k, v),
      removeItem: (k: string) => pending.delete(k),
    })

    try {
      const args = { display_name: '新简历' }

      db.createNewResume.mockRejectedValueOnce(Error('断线'))

      if (reason === '读失败')
        db.findPreparedCloudResume.mockRejectedValueOnce(Error('读取中断'))
      else db.findPreparedCloudResume.mockResolvedValueOnce(null)

      await expect(run('create_resume', args)).rejects.toThrow('核对')

      const id = db.createNewResume.mock.calls[0][3].operationId

      db.findPreparedCloudResume.mockResolvedValueOnce({ resume_id: id })

      expect(await run('create_resume', args)).toMatchObject({
        resumeId: id,
        opened: false,
      })

      expect(db.findPreparedCloudResume).toHaveBeenLastCalledWith(
        expect.objectContaining({ resumeId: id, ownerId: 'owner' }),
      )

      expect(db.createNewResume).toHaveBeenCalledOnce()
      db.createNewResume.mockResolvedValueOnce({ resume_id: 'another' })
      await run('create_resume', args)
      expect(db.createNewResume.mock.calls[1][3].operationId).not.toBe(id)
    } finally {
      vi.unstubAllGlobals()
    }
  },
)

test.each([{ display_name: 42 }, { display_name: '简历', description: {} }])(
  '拒绝非文本名称或描述 %j',
  async (args) => {
    const decide = vi.fn()

    setConfirmHandler(decide)
    expect(await run('create_resume', args)).toHaveProperty('error')
    expect(decide).not.toHaveBeenCalled()
  },
)

test('创建回执丢失后连续查空和取消不释放原目标，迟到提交时只认回原简历', async () => {
  const pending = new Map<string, string>()

  vi.stubGlobal('localStorage', {
    getItem: (k: string) => pending.get(k) ?? null,
    setItem: (k: string, v: string) => pending.set(k, v),
    removeItem: (k: string) => pending.delete(k),
  })

  try {
    const args = { display_name: '迟到的简历' }

    db.createNewResume.mockRejectedValueOnce(Error('响应丢失'))

    db.findPreparedCloudResume
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)

    await expect(run('create_resume', args)).rejects.toThrow('核对')

    const id = db.createNewResume.mock.calls[0][3].operationId

    expect(await run('create_resume', args)).toHaveProperty('error')
    expect([...pending.values()]).toEqual([id])
    setConfirmHandler(async () => ({ kind: 'reject' }))
    expect(await run('create_resume', args)).toMatchObject({ cancelled: true })
    setConfirmHandler(async () => ({ kind: 'accept' }))
    db.findPreparedCloudResume.mockResolvedValueOnce({ resume_id: id })

    expect(
      await run('create_resume', { ...args, createAnother: true }),
    ).toMatchObject({ ok: true, resumeId: id })

    expect(db.createNewResume).toHaveBeenCalledOnce()

    expect(
      db.findPreparedCloudResume.mock.calls.map(([target]) => target.resumeId),
    ).toEqual([id, id, id])

    expect(pending.size).toBe(0)
  } finally {
    vi.unstubAllGlobals()
  }
})
