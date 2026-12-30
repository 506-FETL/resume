import { io, args, local, changes, keywords, snapshot } from './fixture'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import user, { type SupabaseUser } from '@/modules/identity/store'
import useJdVariantStore from '@/modules/optimization/store'

const state = useJdVariantStore.getState

const login = (id: string) =>
  user.getState().setCurrentUser({ id } as SupabaseUser)

beforeEach(() => {
  vi.resetAllMocks()
  login('owner')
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

  io.update.mockImplementation(async (_, __, updater) =>
    updater({ evidence: [], resolutions: {} }),
  )

  io.cloudSave.mockResolvedValue({ draftId: 'draft', revision: 'r2' })
  io.localSave.mockResolvedValue({ draftId: 'local-draft', revision: 'r2' })
})

afterEach(() => {
  for (const id of Object.keys(state().tasks)) state().clearTask(id)
  useJdVariantStore.setState({ tasks: {} })
})

it('云端仅保存完成的改写，展示匹配率并复制检查记录', async () => {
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

  expect(io.cloudSave).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      display_name: '通用版 - Web',
      derived_status: 'ready',
      snapshot: expect.objectContaining(snapshot('after')),
    }),
    'owner',
    expect.any(Function),
  )

  expect(io.refreshDraft).toHaveBeenCalledOnce()

  await expect(io.update.mock.results[0].value).resolves.toMatchObject({
    evidence: [{ id: 'source' }],
  })
})

it('离线生成复用关键词，失败后可直接重试，只在保存后刷新列表', async () => {
  io.rewrite.mockRejectedValueOnce(Error('中断'))
  await state().startGenerate(local)
  expect(state().tasks[local.parentResumeId].phase).toBe('error')
  expect(io.localSave).not.toHaveBeenCalled()
  expect(io.refreshDraft).not.toHaveBeenCalled()
  await state().startGenerate(local)
  expect(io.parse).not.toHaveBeenCalled()
  expect(io.localSave).toHaveBeenCalledOnce()
  expect(io.refreshDraft).toHaveBeenCalledOnce()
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
  expect(io.rewrite).not.toHaveBeenCalled()
  expect(io.parse).not.toHaveBeenCalled()
  io.parse.mockResolvedValueOnce({ content: '{"keywords":["前端",null]}' })
  await state().startGenerate(args)
  expect(state().tasks.parent.errorMessage).toContain('关键词太少')
  expect(io.cloudSave).not.toHaveBeenCalled()
})

it.each([local, args])('丢失 $parentResumeId 时不生成副本', async (input) => {
  io.localParent.mockResolvedValue(undefined)
  io.cloudParent.mockResolvedValue(null)
  await state().startGenerate(input)

  expect(state().tasks[input.parentResumeId]).toMatchObject({
    phase: 'error',
    errorMessage: '源简历不存在',
  })

  expect(io.rewrite).not.toHaveBeenCalled()
})

it('取消正在改写的云端任务会中断请求，不创建副本', async () => {
  io.rewrite.mockImplementation(() => new Promise(() => {}))

  const task = state().startGenerate(args)

  await vi.waitFor(() => expect(io.rewrite).toHaveBeenCalled())
  state().abortTask('parent')
  await task
  expect(io.rewrite.mock.calls[0][2].abortController.signal.aborted).toBe(true)
  expect(state().tasks.parent.phase).toBe('aborted')

  expect(io.cloudSave).not.toHaveBeenCalled()
})

it('切换账号中断解析，旧任务不能在新账号下创建草稿', async () => {
  io.parse.mockImplementation(() => new Promise(() => {}))

  const task = state().startGenerate(args)

  await vi.waitFor(() => expect(io.parse).toHaveBeenCalled())
  login('another')
  await task

  expect(state().tasks).toEqual({})
  expect(io.parse.mock.calls[0][2].abortController.signal.aborted).toBe(true)

  expect(io.rewrite).not.toHaveBeenCalled()
})

it('任务记录发起时的岗位和原始 JD，用户编辑的内容才用于生成', async () => {
  const job = { id: 'job', jdText: '岗位原文' }

  await state().startGenerate(args, job)

  expect(state().tasks.parent).toMatchObject({
    phase: 'success',
    job,
    submittedJd: args.jdText,
  })

  expect(io.cloudSave.mock.calls[0][0].linked_jd_text).toBe(args.jdText)
})

it('同一原稿生成中又提交其他岗位，不中止或重复请求模型', async () => {
  const job = { id: 'a', jdText: '甲岗位' }
  const first = state().startGenerate(args, job)
  const second = state().startGenerate(args, { id: 'b', jdText: '乙岗位' })

  await Promise.all([first, second])
  expect(io.parse).toHaveBeenCalledOnce()
  expect(io.rewrite).toHaveBeenCalledOnce()
  expect(state().tasks.parent).toMatchObject({ job, phase: 'success' })
})

it('同账号更新会话保留任务，切号再回来不恢复任何成功或失败的旧任务', async () => {
  await state().startGenerate(local)
  io.parse.mockRejectedValueOnce(new Error('解析失败'))
  await state().startGenerate(args)
  login('owner')
  expect(state().tasks.parent.phase).toBe('error')
  expect(state().tasks[local.parentResumeId].phase).toBe('success')
  login('other')
  expect(state().tasks).toEqual({})
  login('owner')
  expect(state().tasks).toEqual({})
})
