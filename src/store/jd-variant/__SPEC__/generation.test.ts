import { io, args, local, changes, keywords, snapshot } from './fixture'
import { DraftConflict } from '@/modules/resume/contracts/variant-draft'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import useJdVariantStore from '@/flows/optimization/variants'

const state = useJdVariantStore.getState

beforeEach(() => {
  vi.resetAllMocks()
  io.subscribe.mockReturnValue(io.unsubscribe)
  io.localParent.mockResolvedValue({ data: snapshot('before') })

  io.cloudParent.mockResolvedValue({
    snapshot: {
      ...snapshot('before'),
      templateBinding: {
        source: 'official',
        templateId: 'classic',
        templateVersion: 1,
      },
    },
    displayName: '通用版',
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

  io.update.mockImplementation(async (_, __, updater) =>
    updater({ evidence: [], resolutions: {} }),
  )

  const draft = { revision: 'r1', snapshot: snapshot('before') }

  const receipt = {
    metadata: { changes, keywords, matchRate: 1 },
    revision: 'r2',
  }

  io.cloudFail.mockResolvedValue('failed')
  io.localFail.mockResolvedValue('failed')

  io.cloudClone.mockResolvedValue({
    ...draft,
    draftId: 'draft',
    ownerId: 'owner',
  })

  io.localClone.mockResolvedValue({ ...draft, draftId: 'local-draft' })
  io.cloudApply.mockResolvedValue(receipt)
  io.localApply.mockResolvedValue(receipt)
})

afterEach(() => {
  for (const id of Object.keys(state().tasks)) state().clearTask(id)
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
        templateBinding: {
          source: 'official',
          templateId: 'classic',
          templateVersion: 1,
        },
      }),
    }),
  )

  expect(io.cloudApply).toHaveBeenCalledWith(
    expect.objectContaining({
      draftId: 'draft',
      revision: 'r1',
      ownerId: 'owner',
      snapshot: snapshot('before'),
    }),
    expect.objectContaining({
      changes,
      keywords,
      matchRate: expect.any(Function),
    }),
    expect.any(Function),
  )

  expect(io.complete).toHaveBeenCalledWith(key, 'draft')
  expect(io.unsubscribe).toHaveBeenCalledOnce()

  const abort = vi.spyOn(AbortController.prototype, 'abort')

  state().clearTask('parent')
  expect(abort).not.toHaveBeenCalled()
  abort.mockRestore()
  expect(state().tasks).toEqual({})
  expect(io.cloudDelete).not.toHaveBeenCalled()
})

it('离线重试复用关键词，谱系不可读时保持原文，重新核实后再派生', async () => {
  io.localDerivation.mockRejectedValueOnce(new Error('无法核实谱系'))
  await state().startGenerate(local)

  expect(state().tasks[local.parentResumeId]).toMatchObject({
    phase: 'error',
    errorMessage: '无法核实谱系',
  })

  expect(io.reserve).not.toHaveBeenCalled()
  expect(io.localClone).not.toHaveBeenCalled()
  await state().startGenerate(local)
  expect(io.localDerivation).toHaveBeenCalledTimes(2)
  expect(io.localDerivation).toHaveBeenLastCalledWith(local.parentResumeId)
  expect(io.cloudDerivation).not.toHaveBeenCalled()

  expect(state().tasks[local.parentResumeId]).toMatchObject({
    phase: 'success',
    matchRate: 1,
  })

  expect(io.parse).not.toHaveBeenCalled()

  expect(io.localClone).toHaveBeenCalledWith(
    expect.objectContaining({ draftId: 'local-draft', keywords }),
  )

  expect(io.localApply).toHaveBeenCalledWith(
    expect.objectContaining({ draftId: 'local-draft', revision: 'r1' }),
    expect.objectContaining({
      changes,
      keywords,
      matchRate: expect.any(Function),
    }),
    expect.any(Function),
  )

  expect(io.cloudClone).not.toHaveBeenCalled()
  await state().discardTask(local.parentResumeId)

  expect(io.localDelete).toHaveBeenCalledWith(
    expect.objectContaining({
      draftId: 'local-draft',
      revision: 'r2',
      status: 'ready',
    }),
  )
})

it('岗位描述去掉空白后不足三十字，先阻止派生，不读取源简历', async () => {
  await state().startGenerate({
    ...args,
    jdText: '  ' + '岗'.repeat(29) + '  ',
  })

  expect(state().tasks.parent.errorMessage).toContain('至少需要 30 字')
  expect(io.cloudDerivation).not.toHaveBeenCalled()
  expect(io.cloudParent).not.toHaveBeenCalled()
  expect(io.parse).not.toHaveBeenCalled()
})

it('谱系达到上限和关键词不足都应在复制简历前拦截', async () => {
  io.cloudDerivation.mockRejectedValueOnce(new Error('已达到派生层级上限'))
  await state().startGenerate(args)

  expect(io.cloudDerivation).toHaveBeenCalledExactlyOnceWith(
    args.parentResumeId,
  )

  expect(state().tasks.parent.errorMessage).toContain('派生层级上限')
  expect(io.reserve).not.toHaveBeenCalled()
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
      expect.objectContaining({ draftId: 'local-draft', revision: 'r1' }),
      'AI 改写无效，请重试',
    ),
  )

  expect(io.localApply).not.toHaveBeenCalled()
  await state().discardTask(local.parentResumeId)

  expect(io.localDelete).toHaveBeenCalledWith(
    expect.objectContaining({
      draftId: 'local-draft',
      revision: 'failed',
      status: 'failed',
    }),
  )

  expect(state().tasks).toEqual({})
})

it('取消正在改写的云端任务会中断请求，同时保留可丢弃的草稿', async () => {
  io.rewrite.mockImplementation(() => new Promise(() => {}))

  let release!: (revision: string) => void

  io.cloudFail.mockImplementationOnce(
    () =>
      new Promise<string>((resolve) => {
        release = resolve
      }),
  )

  const task = state().startGenerate(args)

  await vi.waitFor(() => expect(io.rewrite).toHaveBeenCalled())
  state().abortTask('parent')
  await task
  expect(io.rewrite.mock.calls[0][2].abortController.signal.aborted).toBe(true)
  expect(state().tasks.parent.phase).toBe('aborted')

  await vi.waitFor(() =>
    expect(io.cloudFail).toHaveBeenCalledWith(
      expect.objectContaining({
        draftId: 'draft',
        revision: 'r1',
        ownerId: 'owner',
      }),
      '已取消',
    ),
  )

  const discard = state().discardTask('parent')

  expect(io.cloudDelete).not.toHaveBeenCalled()
  release('failed')
  await discard

  expect(io.cloudDelete).toHaveBeenCalledWith(
    expect.objectContaining({
      draftId: 'draft',
      revision: 'failed',
      status: 'failed',
    }),
  )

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

it('提交时副本已修改，释放目标映射且不标记失败、不丢弃用户的修改', async () => {
  io.cloudApply.mockRejectedValueOnce(new DraftConflict())
  await state().startGenerate(args)

  expect(state().tasks.parent).toMatchObject({
    phase: 'error',
    draftResumeId: null,
    errorMessage: expect.stringContaining('副本已更改'),
  })

  expect(io.complete).toHaveBeenCalledWith(expect.any(String), 'draft')
  await state().discardTask(args.parentResumeId)
  expect(io.cloudFail).not.toHaveBeenCalled()
  expect(io.cloudDelete).not.toHaveBeenCalled()
})

it('收到已经完成的副本回执，不二次改写或重新计算匹配率', async () => {
  io.cloudClone.mockResolvedValueOnce({
    draftId: 'draft',
    ownerId: 'owner',
    revision: 'ready-retry',
    completed: { changes, keywords, matchRate: 0.7 },
  })

  await state().startGenerate(args)

  expect(state().tasks.parent).toMatchObject({
    phase: 'success',
    matchRate: 0.7,
    changes,
    keywords,
  })

  expect(io.rewrite).not.toHaveBeenCalled()
  expect(io.cloudApply).not.toHaveBeenCalled()
  await state().discardTask('parent')

  expect(io.cloudDelete).toHaveBeenCalledWith({
    draftId: 'draft',
    ownerId: 'owner',
    revision: 'ready-retry',
    status: 'ready',
    parentResumeId: 'parent',
  })
})

it('查询草稿期间账户切走又返回，旧任务的写前校验仍会失败', async () => {
  let release!: () => void

  const pending = new Promise<void>((resolve) => {
    release = resolve
  })

  const insert = vi.fn()

  io.cloudClone.mockImplementationOnce(
    async ({ assertCurrent }: { assertCurrent: () => void }) => {
      await pending
      assertCurrent()
      insert()
    },
  )

  const task = state().startGenerate(args)

  await vi.waitFor(() => expect(io.cloudClone).toHaveBeenCalledOnce())

  const onChange = io.subscribe.mock.calls[0][0]

  onChange({ currentUser: { id: 'other' } })
  onChange({ currentUser: { id: 'owner' } })
  release()
  await task
  expect(state().tasks.parent.phase).toBe('aborted')
  expect(insert).not.toHaveBeenCalled()
  expect(io.rewrite).not.toHaveBeenCalled()
})
