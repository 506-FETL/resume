import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import useJdVariantStore from '@/flows/optimization/variants'
import { controllers } from '../generate/task-state'
import { readVariantModel } from '../generate/model-timeout'

const io = vi.hoisted(() => ({
  subscribe: vi.fn(),
  unsubscribe: vi.fn(),
  parse: vi.fn(),
  rewrite: vi.fn(),
  tree: vi.fn(),
  localParent: vi.fn(),
  cloudParent: vi.fn(),
  cloudClone: vi.fn(),
  localClone: vi.fn(),
  cloudApply: vi.fn(),
  localApply: vi.fn(),
  cloudReady: vi.fn(),
  localReady: vi.fn(),
  cloudFail: vi.fn(),
  localFail: vi.fn(),
  cloudDelete: vi.fn(),
  localDelete: vi.fn(),
  reserve: vi.fn(),
  complete: vi.fn(),
  update: vi.fn(),
}))

vi.mock('@/store/user', () => ({
  default: {
    getState: () => ({ currentUser: { id: 'owner' } }),
    subscribe: io.subscribe,
  },
}))

vi.mock('@/flows/model/structured', () => ({
  parseLlmJsonObject: JSON.parse,
  runJdVariantParse: io.parse,
  runJdVariantRewrite: io.rewrite,
}))

vi.mock('@/modules/optimization/adapters/indexeddb/lineage', () => ({
  fetchOfflineVariantTree: io.tree,
}))

vi.mock('@/modules/resume/adapters/indexeddb', async () => ({
  ...(await import('@/modules/resume/domain/identity')),

  getOfflineResumeById: io.localParent,
}))

vi.mock('@/modules/resume/adapters/supabase/get-by-id', () => ({
  getResumeById: io.cloudParent,
}))

vi.mock('@/modules/optimization/adapters/indexeddb/variants', () => ({
  cloneOfflineResumeAsDraft: io.localClone,
  applyOfflineVariantChanges: io.localApply,
  markOfflineVariantReady: io.localReady,
  markOfflineVariantFailed: io.localFail,
  deleteOfflineDraftVariant: io.localDelete,
}))

vi.mock('@/modules/optimization/adapters/variant', () => ({
  fetchVariantTree: io.tree,
  cloneResumeAsDraft: io.cloudClone,
  applyVariantChanges: io.cloudApply,
  markVariantReady: io.cloudReady,
  markVariantFailed: io.cloudFail,
  deleteDraftVariant: io.cloudDelete,
}))

vi.mock('@/modules/optimization/adapters/preparation/storage', () => ({
  reserveDerivedPreparationId: io.reserve,
  completeDerivedPreparation: io.complete,
  updatePreparation: io.update,
  loadPreparation: async () => ({
    evidence: [{ id: 'source' }],
    resolutions: {},
  }),
}))

const keywords = ['前端', '交互', '性能']
const args = { parentResumeId: 'parent', jdText: '前端交互与性能优化' }

const local = {
  ...args,
  parentResumeId: 'local-parent',
  reuseKeywords: keywords,
}

const changes = keywords.map((keyword, index) => ({
  section: 'work_experience',
  itemId: 'job-' + index,
  fieldPath: 'description',
  before: '负责开发项目' + index,
  after: '负责' + keyword + '开发' + index,
  matchedKeywords: [keyword],
  reason: '突出职责',
}))

const snapshot = (field: 'before' | 'after') => ({
  work_experience: {
    items: changes.map((c) => ({ entryId: c.itemId, workInfo: c[field] })),
  },
})

const state = useJdVariantStore.getState

beforeEach(() => {
  vi.resetAllMocks()
  io.subscribe.mockReturnValue(io.unsubscribe)
  io.tree.mockResolvedValue({ root: { resumeId: 'parent', children: [] } })
  io.localParent.mockResolvedValue({ data: snapshot('before') })

  io.cloudParent.mockResolvedValue({
    ...snapshot('before'),
    display_name: '通用版',
    template_binding: { source: 'official' },
  })

  io.parse.mockImplementation(async (_, emit) => {
    emit({ reasoning: '提取要求' })

    return {
      content: JSON.stringify({
        keywords: [...keywords, null, '前端'],
        summary: 'Web',
      }),
    }
  })

  io.rewrite.mockImplementation(async (_, emit) => {
    const content = JSON.stringify({ changes })

    emit({ reasoning: '整理经历' })
    emit({ content })

    return { content }
  })

  io.reserve.mockImplementation(async (_, offline) =>
    offline ? 'local-draft' : 'draft',
  )

  io.complete.mockResolvedValue(undefined)
  io.update.mockImplementation(async (_, __, updater) => updater())
  io.cloudApply.mockResolvedValue(snapshot('after'))
  io.localApply.mockResolvedValue(snapshot('after'))
})

afterEach(() => {
  vi.useRealTimers()

  for (const ctrl of controllers.values()) ctrl.abort()
  controllers.clear()
  useJdVariantStore.setState({ tasks: {} })
})

it('云端按账号和来源保留草稿身份，完整校验改写并从落库结果计算匹配率', async () => {
  io.complete.mockRejectedValueOnce(new Error('清理失败'))
  await state().startGenerate(args)

  expect(state().tasks.parent).toMatchObject({
    phase: 'success',
    draftResumeId: 'draft',
    keywords,
    changes,
    matchRate: 1,
    completedSections: ['work_experience'],
    parseReasoning: '提取要求',
    rewriteReasoning: '整理经历',
  })

  const key = JSON.stringify(['owner', 'parent', args.jdText, null])

  expect(io.reserve).toHaveBeenCalledWith(key, false)
  expect(io.update).toHaveBeenCalledBefore(io.cloudClone)

  await expect(io.update.mock.results[0].value).resolves.toMatchObject({
    evidence: [{ id: 'source' }],
  })

  expect(io.cloudClone).toHaveBeenCalledWith(
    expect.objectContaining({
      draftId: 'draft',
      expectedOwner: 'owner',
      summary: 'Web',
      keywords,
      parent: expect.objectContaining({
        resume_id: 'parent',
        display_name: '通用版',
        templateBinding: { source: 'official' },
      }),
    }),
  )

  expect(io.cloudApply).toHaveBeenCalledWith(
    'draft',
    expect.objectContaining(snapshot('before')),
    changes,
    'owner',
  )

  expect(io.cloudReady).toHaveBeenCalledWith(
    'draft',
    expect.objectContaining({ matchRate: 1, changes, expectedOwner: 'owner' }),
  )

  expect(io.complete).toHaveBeenCalledWith(key)
  expect(io.unsubscribe).toHaveBeenCalledOnce()
  expect(controllers.size).toBe(0)
  state().clearTask('parent')
  expect(state().tasks).toEqual({})
  expect(io.cloudDelete).not.toHaveBeenCalled()
})

it('离线重试复用关键词，谱系暂时不可读时仍可生成', async () => {
  io.tree.mockRejectedValueOnce(new Error('旧数据'))
  await state().startGenerate(local)

  expect(state().tasks[local.parentResumeId]).toMatchObject({
    phase: 'success',
    matchRate: 1,
  })

  expect(io.parse).not.toHaveBeenCalled()

  expect(io.localClone).toHaveBeenCalledWith(
    expect.objectContaining({ draftId: 'local-draft', keywords }),
  )

  expect(io.localApply).toHaveBeenCalledWith('local-draft', changes)

  expect(io.localReady).toHaveBeenCalledWith(
    'local-draft',
    expect.objectContaining({ changes, keywords, matchRate: 1 }),
  )

  expect(io.cloudClone).not.toHaveBeenCalled()
})

it('谱系达到上限和关键词不足都应在复制简历前拦截', async () => {
  interface Node {
    resumeId: string
    children: Node[]
  }

  const root = [1, 2, 3, 4, 5].reduce<Node>(
    (child, n) => ({
      resumeId: String(n),
      children: [{ resumeId: 'other', children: [] }, child],
    }),
    { resumeId: 'parent', children: [] },
  )

  io.tree.mockResolvedValueOnce({ root })
  await state().startGenerate(args)
  expect(state().tasks.parent.errorMessage).toContain('派生层级过深')
  expect(io.parse).not.toHaveBeenCalled()
  io.parse.mockResolvedValueOnce({ content: '{"keywords":["前端",null]}' })
  await state().startGenerate(args)
  expect(state().tasks.parent.errorMessage).toContain('关键词太少')
  expect(io.cloudClone).not.toHaveBeenCalled()
})

it.each([local, args])(
  '丢失 $parentResumeId 时不给新草稿分配身份',
  async (input) => {
    io.localParent.mockResolvedValue(undefined)
    io.cloudParent.mockResolvedValue(null)
    await state().startGenerate(input)

    expect(state().tasks[input.parentResumeId]).toMatchObject({
      phase: 'error',
      errorMessage: '源简历不存在',
    })

    expect(io.reserve).not.toHaveBeenCalled()
  },
)

it('改写不完整时标记离线草稿失败，丢弃后才删除草稿', async () => {
  io.rewrite.mockResolvedValueOnce({ content: '{"changes":[]}' })
  await state().startGenerate(local)
  expect(state().tasks[local.parentResumeId].phase).toBe('error')

  await vi.waitFor(() =>
    expect(io.localFail).toHaveBeenCalledWith(
      'local-draft',
      'AI 改写无效，请重试',
    ),
  )

  expect(io.localApply).not.toHaveBeenCalled()
  await state().discardTask(local.parentResumeId)
  expect(io.localDelete).toHaveBeenCalledWith('local-draft')
  expect(state().tasks).toEqual({})
})

it('取消正在改写的云端任务会中断请求，同时保留可丢弃的草稿', async () => {
  io.rewrite.mockImplementation(() => new Promise(() => {}))

  const task = state().startGenerate(args)

  await vi.waitFor(() => expect(io.rewrite).toHaveBeenCalled())
  state().abortTask('parent')
  await task
  expect(io.rewrite.mock.calls[0][2].abortController.signal.aborted).toBe(true)
  expect(state().tasks.parent.phase).toBe('aborted')

  await vi.waitFor(() =>
    expect(io.cloudFail).toHaveBeenCalledWith('draft', '已取消'),
  )

  await state().discardTask('parent')
  expect(io.cloudDelete).toHaveBeenCalledWith('draft')
  expect(state().tasks).toEqual({})
})

it('切换账号中断解析，旧任务不能在新账号下创建草稿', async () => {
  io.parse.mockImplementation(() => new Promise(() => {}))

  const task = state().startGenerate(args)

  await vi.waitFor(() => expect(io.parse).toHaveBeenCalled())
  io.subscribe.mock.calls[0][0]({ currentUser: { id: 'another' } })
  await task

  expect(state().tasks.parent).toMatchObject({
    phase: 'aborted',
    errorMessage: expect.stringContaining('登录状态已改变'),
  })

  expect(io.reserve).not.toHaveBeenCalled()
  expect(io.unsubscribe).toHaveBeenCalledOnce()
})

it('超时时主动中断模型并清理定时器', async () => {
  vi.useFakeTimers()

  const read = vi.fn((_ctrl: AbortController) => new Promise(() => {}))
  const task = readVariantModel(new AbortController().signal, read)
  const failure = expect(task).rejects.toThrow('岗位定制超时')

  await vi.runAllTimersAsync()
  await failure
  expect(read.mock.calls[0][0].signal.aborted).toBe(true)
  expect(vi.getTimerCount()).toBe(0)
})
