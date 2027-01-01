import { next as Automerge } from '@automerge/automerge'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ResumeNotFoundError } from '@/modules/resume/contracts/identity'
import { registerRichTextSession } from '@/modules/resume/application/document/rich-text-session'
import useResumeConfigStore from '../config'
import useResumeStore from '../form'
import { applyResumeFieldToDocument } from '../apply-field'
import {
  clearSyncTimers,
  getCloudAppearanceSource,
} from '../helpers/sync-service'

const io = vi.hoisted(() => ({
  load: vi.fn(),
  snapshot: vi.fn(),
  cloud: vi.fn(),
  user: vi.fn(),
  preload: vi.fn(),
  notify: vi.fn(),
  saveLocal: vi.fn(),
  readLocal: vi.fn(),
  toast: vi.fn(),
}))

vi.mock('@/modules/resume/adapters/automerge/document-loader', () => ({
  loadDocumentManager: io.load,
}))

vi.mock('@/modules/resume/adapters/automerge/document/read-snapshot', () => ({
  readAutomergeSnapshot: io.snapshot,
}))

vi.mock('@/modules/resume/adapters/supabase/cloud-reads', () => ({
  readCloudResumeAppearance: io.cloud,
}))

vi.mock('@/modules/resume/adapters/indexeddb/mutations', () => ({
  updateOfflineResume: io.saveLocal,
}))

vi.mock('@/modules/resume/adapters/indexeddb/queries', () => ({
  getOfflineResumeById: io.readLocal,
}))

vi.mock('@/modules/identity/store/account', () => ({
  accountIdentity: {
    getState: io.user,
  },
}))

vi.mock('@/modules/resume/flows/preload-template', () => ({
  preloadTemplate: io.preload,
}))

vi.mock('@/modules/resume/application/working-document-sync', () => ({
  notifyWorkingDocumentPersisted: io.notify,
}))

vi.mock('sonner', () => ({ toast: { error: io.toast } }))

const state = useResumeStore.getState
const config = useResumeConfigStore.getState

const templateBinding = {
  source: 'official',
  templateId: 'classic',
  templateVersion: 1,
} as const

const collaboration = {
  source: {
    kind: 'collaboration' as const,
    documentUrl: 'url',
    sessionId: 'session',
    documentData: 'doc',
  },
}

let doc: Record<string, unknown>
const handle = { doc: () => doc, on: vi.fn(), off: vi.fn() }

const manager = {
  change: vi.fn((fn: (target: typeof doc) => void) => fn(doc)),
  applyWriteOps: vi.fn(),
  destroy: vi.fn(),
  saveToSupabase: vi.fn(),
  canPersist: vi.fn(() => true),
  cloneDocument: vi.fn((d: typeof doc) => structuredClone(d)),
  initialize: vi.fn(async (_snapshot, preload) => {
    preload(templateBinding)

    return handle
  }),
}

class DocumentManager {
  constructor() {
    return manager
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  doc = { templateBinding, _metadata: { updatedAt: '2026-01-15' } }
  io.load.mockResolvedValue({ DocumentManager })
  io.snapshot.mockResolvedValue(null)
  io.user.mockReturnValue({ userId: 'owner' })

  io.cloud.mockResolvedValue({
    display_name: '工程师',
    updated_at: '2026-01-10',
    font: { fontSize: 15 },
  })

  io.readLocal.mockResolvedValue({
    data: { templateBinding },
    display_name: '离线版',
    updated_at: '2026-01-01',
  })
})

afterEach(() => {
  clearSyncTimers()
  useResumeStore.setState(useResumeStore.getInitialState(), true)
  config().resetConfig()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it('连续输入只在防抖到期时捕获最后一稿，手动保存不重复入队', async () => {
  vi.useFakeTimers()
  await state().loadResumeData('cloud')
  manager.cloneDocument.mockClear()
  manager.saveToSupabase.mockClear()

  for (const name of ['小', '小林', '小林同学'])
    state().updateForm('basics', { name })

  expect(manager.cloneDocument).not.toHaveBeenCalled()
  await vi.runAllTimersAsync()
  expect(manager.cloneDocument).not.toHaveBeenCalled()

  expect(manager.saveToSupabase.mock.calls[0][1].config.basics.name).toBe(
    '小林同学',
  )

  await state().manualSync()
  expect(manager.saveToSupabase).toHaveBeenCalledOnce()
})

it('自动保存中继续输入仍按防抖等待，手动和离开同时提交同一修订只写一次', async () => {
  vi.useFakeTimers()
  await state().loadResumeData('cloud')
  manager.saveToSupabase.mockClear()
  manager.cloneDocument.mockClear()

  manager.saveToSupabase.mockImplementationOnce(async () => {
    state().updateForm('basics', { name: '第二稿' })
  })

  state().updateForm('basics', { name: '第一稿' })
  await vi.advanceTimersByTimeAsync(3000)
  expect(manager.saveToSupabase).toHaveBeenCalledOnce()
  expect(state().lastSyncTime).toBe(Date.now())
  expect(state().pendingChanges).toBe(true)
  await Promise.all([state().manualSync(), state().flushPendingChanges()])
  await vi.runAllTimersAsync()
  expect(manager.saveToSupabase).toHaveBeenCalledTimes(2)
  expect(manager.cloneDocument).not.toHaveBeenCalled()

  expect(manager.saveToSupabase.mock.calls[1][1].config.basics.name).toBe(
    '第二稿',
  )
})

it.each([false, true])(
  '慢网连续到达三轮防抖，只保存首稿与末稿，手动提交后切稿 %s',
  async (switching) => {
    vi.useFakeTimers()
    await state().loadResumeData('cloud')
    manager.cloneDocument.mockClear()
    manager.saveToSupabase.mockClear()

    let finish!: () => void

    manager.saveToSupabase.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finish = resolve
      }),
    )

    for (const name of ['甲', '乙', '丙']) {
      state().updateForm('basics', { name })
      await vi.advanceTimersByTimeAsync(3000)
    }

    const clonesDuringSave = manager.cloneDocument.mock.calls.length

    const leaving = switching
      ? Promise.all([state().manualSync(), state().loadResumeData('other')])
      : undefined

    finish()
    await vi.runAllTimersAsync()
    await leaving

    if (switching) expect(state().currentResumeId).toBe('other')

    expect(clonesDuringSave).toBe(0)
    expect(manager.cloneDocument).not.toHaveBeenCalled()

    expect(
      manager.saveToSupabase.mock.calls.map(
        ([, saved]) => saved.config.basics.name,
      ),
    ).toEqual(['甲', '丙'])

    expect(state().pendingChanges).toBe(false)
  },
)

it('合并表单、显隐和外观到文档，保存时使用更新后的绑定和字段', async () => {
  await state().loadResumeData('cloud')

  expect(state()).toMatchObject({
    documentDisplayName: '工程师',
    documentUpdatedAt: '2026-01-10',
  })

  manager.saveToSupabase.mockClear()
  io.notify.mockClear()
  state().updateForm('basics', { name: '小林', phone: undefined })
  expect(doc.basics).toEqual({ name: '小林' })
  expect(state().getResumeFormData().basics.name).toBe('小林')
  state().toggleVisibility('job_intent')
  expect(state().getVisibility('job_intent')).toBe(false)
  state().setVisibility('job_intent', false)
  expect(state().getVisibility('job_intent')).toBe(true)
  state().updateOrder(['job_intent', 'work_experience'])
  state().changeType('modern')

  const binding = { ...templateBinding, templateVersion: 2 }

  state().setTemplateBinding(binding)
  config().updateFont({ fontSize: 16 })
  config().updateTheme({ theme: 'green' })
  config().updateSpacing({ sectionSpacing: 22 })

  const changed = state().documentChangeRevision

  state().updateAppearanceConfig({})
  expect(state().documentChangeRevision).toBe(changed)

  expect(doc).toMatchObject({
    templateBinding: binding,
    type: 'modern',
    order: ['job_intent', 'work_experience'],
    visibility: { job_intent: false },
    font: { fontSize: 16 },
    theme: { theme: 'green' },
    spacing: { sectionSpacing: 22 },
  })

  const ops = [
    { kind: 'updateText' as const, path: ['basics', 'name'], value: '小杨' },
  ]

  state().updateFormFields('basics', { ...state().basics, name: '小杨' }, ops)
  expect(manager.applyWriteOps).toHaveBeenCalledWith(doc, ops)
  expect(state().basics.name).toBe('小杨')
  await state().manualSync()
  expect(manager.saveToSupabase).toHaveBeenCalledOnce()

  expect(io.notify).toHaveBeenCalledWith(
    'cloud',
    expect.objectContaining({ templateBinding: binding }),
  )

  expect(state().pendingChanges).toBe(false)
})

it.each(['local-3', 'cloud'])(
  '重置 %s 时保留当前模板与类型，保存的正文和外观与表单一致',
  async (id) => {
    await state().loadResumeData(id)

    const binding = { ...templateBinding, templateVersion: 3 }

    state().setTemplateBinding(binding)
    state().changeType('modern')
    state().updateForm('basics', { name: '旧姓名' })
    state().updateOrder(['hobbies'])
    config().updateFont({ fontSize: 21 })

    if (id === 'cloud') {
      manager.change.mockImplementationOnce((change) => {
        const changed = Automerge.change(Automerge.from(doc), change)

        doc = Automerge.toJS(Automerge.load(Automerge.save(changed)))
      })
    }

    state().resetToDefaults()
    expect(state().syncError).toBeNull()

    const snapshot = state().getPersistedSnapshot()

    expect(snapshot).toMatchObject({
      templateBinding: binding,
      type: 'modern',
      basics: useResumeStore.getInitialState().basics,
      order: useResumeStore.getInitialState().order,
      font: useResumeConfigStore.getInitialState().font,
    })

    await state().manualSync()
    expect(state().pendingChanges).toBe(false)

    if (id === 'cloud') {
      expect(doc).toMatchObject(snapshot)
      expect(io.notify).toHaveBeenLastCalledWith(id, snapshot)
    } else
      expect(io.saveLocal).toHaveBeenLastCalledWith(id, {
        expectedUpdatedAt: '2026-01-01',
        snapshot,
      })
  },
)

it.each([false, true])(
  '模板提交失败时回滚模板和保存状态，保留原有待保存内容 %s',
  async (dirty) => {
    await state().loadResumeData('cloud')

    if (dirty) state().updateForm('basics', { name: '修改后的名字' })

    const before = state()

    manager.change.mockImplementationOnce(() => {
      throw new Error('只读')
    })

    expect(() =>
      state().setTemplateBinding({ ...templateBinding, templateVersion: 3 }),
    ).toThrow('只读')

    expect(state().templateBinding).toEqual(templateBinding)

    expect(state()).toMatchObject({
      pendingChanges: dirty,
      documentChangeRevision: before.documentChangeRevision,
      syncError: before.syncError,
    })

    await state().manualSync()
    expect(manager.saveToSupabase).toHaveBeenCalledTimes(dirty ? 1 : 0)

    if (dirty)
      expect(manager.saveToSupabase.mock.calls[0][1].config.basics.name).toBe(
        '修改后的名字',
      )
  },
)

it('协作读者不查询所有者数据，切回离线后忽略旧句柄的变更', async () => {
  manager.canPersist.mockReturnValue(false)

  try {
    await state().loadResumeData('cloud', collaboration)
    expect(io.cloud).not.toHaveBeenCalled()
    expect(io.snapshot).not.toHaveBeenCalled()

    const change = handle.on.mock.calls[0][1]

    const revision = state().documentChangeRevision

    change({ doc: { ...doc, basics: { name: '来自协作' } } })
    expect(state().documentChangeRevision).toBe(revision + 1)
    expect(state().basics.name).toBe('来自协作')
    expect(state().pendingChanges).toBe(false)
    await state().syncToSupabase()
    expect(manager.saveToSupabase).not.toHaveBeenCalled()

    await expect(
      applyResumeFieldToDocument('cloud', 'basics', {
        expected: { name: '来自协作' },
        next: { name: '新名字' },
      }),
    ).rejects.toThrow('尚未就绪')

    await state().loadResumeData('local-next')
    expect(handle.off).toHaveBeenCalledWith('change', change)
    expect(manager.destroy).toHaveBeenCalledOnce()
    change({ doc: { ...doc, basics: { name: '失效事件' } } })
    expect(state().basics.name).not.toBe('失效事件')
    expect(state().documentDisplayName).toBe('离线版')
    expect(state().documentUpdatedAt).toBe('2026-01-01')
    state().cleanup()
    state().resetToDefaults()
    expect(state().templateBinding).toBeUndefined()
  } finally {
    manager.canPersist.mockReturnValue(true)
  }
})

it('旧经历补齐条目身份时只保存一次，使用当前文档的云端外观', async () => {
  config().replaceConfig({ font: { fontSize: 19 } })
  doc.work_experience = { items: [{ workInfo: '开发维护后台' }] }
  await state().loadResumeData('cloud')
  expect(manager.saveToSupabase).toHaveBeenCalledOnce()
  expect(manager.saveToSupabase.mock.calls[0][1].config.font.fontSize).toBe(15)

  expect(doc.work_experience).toMatchObject({
    items: [{ entryId: expect.any(String) }],
  })
})

it('助手直接切到另一份简历改正文时，不把上一份的字体写入新稿', async () => {
  await state().loadResumeData('local-prev')
  config().replaceConfig({ font: { fontSize: 20 } })
  doc.basics = { name: '原名' }

  await applyResumeFieldToDocument('cloud', 'basics', {
    expected: { name: '原名' },
    next: { name: '新名字' },
  })

  expect(manager.saveToSupabase.mock.calls[0][1].config).toMatchObject({
    font: { fontSize: 15 },
    basics: { name: '新名字' },
  })
})

it('协作者沿用授权快照，云稿缺少样式时不把默认值写回，手调后再保存', async () => {
  doc.font = { fontSize: 18 }
  await state().loadResumeData('cloud', collaboration)
  expect(config().font.fontSize).toBe(18)

  delete doc.font
  io.cloud.mockResolvedValueOnce({ display_name: '旧稿' })
  await state().loadResumeData('other')
  expect(state().pendingChanges).toBe(false)
  state().updateForm('basics', { name: '新名字' })
  await state().manualSync()

  expect(manager.saveToSupabase.mock.calls[0][1].config).not.toHaveProperty(
    'font',
  )

  config().updateFont({ fontSize: 16 })
  await state().manualSync()
  expect(manager.saveToSupabase.mock.calls[1][1].config.font.fontSize).toBe(16)
})

it('助手首次加载失败后可以直接重试原稿', async () => {
  const edit = () =>
    applyResumeFieldToDocument('cloud', 'basics', {
      expected: { name: '原名' },
      next: { name: '新名字' },
    })

  doc.basics = { name: '原名' }
  io.snapshot.mockRejectedValueOnce(new Error('暂时离线'))
  await expect(edit()).rejects.toThrow('暂时离线')
  await expect(edit()).resolves.toEqual({ written: true })
  expect(manager.saveToSupabase).toHaveBeenCalledOnce()
})

it('切换文档前保存尚未到防抖时间的协作富文本', async () => {
  await state().loadResumeData('cloud')

  const release = registerRichTextSession({
    resumeId: 'cloud',
    flush: () =>
      state().updateForm('self_evaluation', { content: '同伴最新编辑' }),
    disconnect: vi.fn(),
    end: vi.fn(),
  })

  try {
    await state().loadResumeData('local-next')

    expect(
      manager.saveToSupabase.mock.calls[0]?.[1].config.self_evaluation.content,
    ).toBe('同伴最新编辑')
  } finally {
    release()
  }
})

it('初始化中途离开时销毁未绑定的文档管理器，迟到结果不覆盖当前样式', async () => {
  manager.initialize.mockImplementationOnce(async () => {
    state().cleanup()
    config().replaceConfig({ font: { fontSize: 20 } })

    return handle
  })

  await expect(state().loadResumeData('cloud')).rejects.toThrow(
    '已被新的请求替代',
  )

  expect(manager.destroy).toHaveBeenCalledOnce()
  expect(state().docHandle).toBeNull()
  expect(config().font.fontSize).toBe(20)
})

it('未登录、离线协作和云端资源失效均中断加载', async () => {
  await expect(
    state().loadResumeData('local-x', collaboration),
  ).rejects.toThrow('离线简历不支持实时协作')

  io.user.mockReturnValueOnce({ userId: null })
  await expect(state().loadResumeData('cloud')).rejects.toThrow('用户未登录')
  expect(state()).toMatchObject({ isSyncing: false, syncError: '用户未登录' })
  io.readLocal.mockResolvedValueOnce(undefined)

  await expect(state().loadResumeData('local-missing')).rejects.toThrow(
    '离线简历不存在',
  )

  expect(state()).toMatchObject({
    isSyncing: false,
    syncError: '离线简历不存在',
  })

  io.cloud.mockRejectedValueOnce(new ResumeNotFoundError())
  await expect(state().loadResumeData('cloud')).rejects.toThrow('简历不存在')
  io.snapshot.mockRejectedValueOnce(new Error('快照不可用'))
  await expect(state().loadResumeData('cloud')).rejects.toThrow('快照不可用')
  io.load.mockRejectedValueOnce(new Error('chunk'))

  await expect(state().loadResumeData('cloud')).rejects.toThrow(
    '简历编辑组件加载失败',
  )

  expect(state().syncError).toContain('简历编辑组件加载失败')
  expect(manager.initialize).not.toHaveBeenCalled()
})

it('云端请求暂时失败时区分未知归属，后台保存失败时保留待同步内容', async () => {
  vi.useFakeTimers()

  const log = vi.spyOn(console, 'warn').mockImplementation(() => {})

  io.cloud.mockRejectedValueOnce(new Error('暂时离线'))

  expect(await getCloudAppearanceSource('cloud')).toMatchObject({
    appearance: null,
    resumeExists: null,
  })

  await state().loadResumeData('cloud')
  manager.saveToSupabase.mockRejectedValueOnce(new Error('写入失败'))
  state().updateForm('basics', { name: '新简历' })
  await vi.runAllTimersAsync()
  expect(state()).toMatchObject({ pendingChanges: true, syncError: '写入失败' })
  expect(log).not.toHaveBeenCalled()
})

it('保存期间继续输入时等待新一轮落盘，离开前最后的失败会提示', async () => {
  await state().loadResumeData('local-2')

  io.saveLocal.mockImplementationOnce(async () => {
    state().updateForm('basics', { name: '第二稿' })

    return 'new-revision'
  })

  state().updateForm('basics', { name: '初稿' })
  await state().flushPendingChanges()

  expect(
    io.saveLocal.mock.calls.map(([, write]) => write.snapshot.basics.name),
  ).toEqual(['初稿', '第二稿'])

  expect(io.saveLocal.mock.calls[1][1].expectedUpdatedAt).toBe('new-revision')

  io.saveLocal.mockRejectedValueOnce(new Error('磁盘已满'))
  state().updateForm('basics', { name: '第三稿' })
  state().cleanup()

  await vi.waitFor(() =>
    expect(io.toast).toHaveBeenCalledWith('离开前保存失败：磁盘已满'),
  )
})

it('条目写入失败不得用旧文档伪造保存成功，重开后解除阻塞', async () => {
  await state().loadResumeData('cloud')
  manager.saveToSupabase.mockClear()

  manager.change.mockImplementationOnce(() => {
    throw Error('经历已删除')
  })

  state().updateForm('basics', { name: '尚未保存' })
  await state().manualSync()
  await expect(state().flushPendingChanges()).rejects.toThrow('同步失败')
  expect(state().getResumeFormData().basics.name).toBe('尚未保存')
  expect(manager.saveToSupabase).not.toHaveBeenCalled()
  expect(state().pendingChanges).toBe(true)
  await expect(state().loadResumeData('other')).rejects.toThrow('同步失败')
  state().cleanup()
  await state().loadResumeData('other')
  expect(state().documentWriteFailed).toBe(false)
})

it('协作者调整栏目顺序时保留已载入的云端样式', async () => {
  await state().loadResumeData('cloud')

  const change = handle.on.mock.calls[0][1]

  change({
    doc: { ...doc, order: ['hobbies'] },
    patches: [{ path: ['order'] }],
  })

  expect(config().font.fontSize).toBe(15)
  await state().manualSync()
  expect(manager.saveToSupabase.mock.calls[0][1].config.font.fontSize).toBe(15)
})

it('本地输入只更新一次，外部字段变更保留无关栏目和外观', async () => {
  const { Repo } = await import('@automerge/automerge-repo')

  const { applyWriteOpsDefault } =
    await import('@/modules/resume/adapters/automerge/document/operations/apply-write-ops')

  const repo = new Repo({ network: [] })

  const real = repo.create({
    templateBinding,
    basics: { name: '原名' },
    project_experience: state().project_experience,
    font: { fontSize: 15 },
    _metadata: { updatedAt: '2026-01-15' },
  })

  await real.whenReady()
  manager.initialize.mockResolvedValueOnce(real as unknown as typeof handle)
  await state().loadResumeData('cloud')

  const original = state()
  const appearance = config()

  manager.cloneDocument.mockClear()
  manager.saveToSupabase.mockClear()

  try {
    for (const name of ['小', '小林', '小林同学']) {
      manager.change.mockImplementationOnce((fn) => real.change((d) => fn(d)))
      manager.applyWriteOps.mockImplementationOnce(applyWriteOpsDefault)

      state().updateFormFields('basics', { ...state().basics, name }, [
        { kind: 'updateText', path: ['basics', 'name'], value: name },
      ])

      expect(state().project_experience).toBe(original.project_experience)
    }

    expect(real.doc().basics.name).toBe('小林同学')

    expect(state().documentChangeRevision).toBe(
      original.documentChangeRevision + 3,
    )

    expect(manager.cloneDocument).not.toHaveBeenCalled()
    expect(manager.saveToSupabase).not.toHaveBeenCalled()

    real.change((d) => {
      d.basics.name = '来自协作'
    })

    expect(state().basics.name).toBe('来自协作')
    expect(state().project_experience).toBe(original.project_experience)
    expect(config()).toBe(appearance)

    real.change((d) => {
      d.font.fontSize = 18
    })

    expect(config().font.fontSize).toBe(18)
    await state().manualSync()

    expect(manager.saveToSupabase.mock.calls[0][1].config.basics.name).toBe(
      '来自协作',
    )
  } finally {
    clearSyncTimers()
    await repo.shutdown()
  }
})

it('保存失败后只提交当前编辑，不重放旧稿', async () => {
  await state().loadResumeData('local-1')
  io.saveLocal.mockRejectedValueOnce(new Error('繁忙'))
  state().updateForm('basics', { name: '甲' })
  await expect(state().flushPendingChanges()).rejects.toThrow('繁忙')
  expect(state().pendingChanges).toBe(true)
  state().updateForm('basics', { name: '乙' })
  await state().flushPendingChanges()

  expect(
    io.saveLocal.mock.calls.map(([, write]) => write.snapshot.basics.name),
  ).toEqual(['甲', '乙'])

  expect(state().pendingChanges).toBe(false)
})

it('云端保存中输入后直接卸载，保留离开时的最后一稿，重新加载前等它写完', async () => {
  await state().loadResumeData('cloud')

  let finish!: () => void

  manager.saveToSupabase.mockClear().mockReturnValueOnce(
    new Promise<void>((resolve) => {
      finish = resolve
    }),
  )

  state().updateForm('basics', { name: '甲' })

  const pending = state().flushPendingChanges('auto')

  state().updateForm('basics', { name: '乙' })
  state().cleanup()

  const reopen = state().loadResumeData('cloud')

  expect(manager.saveToSupabase).toHaveBeenCalledTimes(1)
  finish()
  await Promise.all([pending, reopen])

  expect(
    manager.saveToSupabase.mock.calls.map(
      ([, write]) => write.config.basics.name,
    ),
  ).toEqual(['甲', '乙'])
})
