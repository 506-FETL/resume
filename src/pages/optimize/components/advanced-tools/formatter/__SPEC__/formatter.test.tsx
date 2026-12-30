// @vitest-environment jsdom
import { notifyResumeReadChanged } from '@/modules/resume/application/read-events'
import { fireEvent, render, screen, cleanup } from '@testing-library/react'
import { useState } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import {
  appliedFindings,
  issue,
  report,
  resume,
} from '@/pages/optimize/__SPEC__/fixture'
import { normalizeResumeFormData } from '@/modules/resume/contracts/schema/normalize'
import type { ResumeToolContext } from '@/modules/optimization/ui/tools/types'
import useAtsStore from '@/pages/optimize/store'
import FormatterTool from '..'
import { TextChanges } from '../text-changes'
import { experienceFields } from '../../benchmark/experience'
import { saveExperience } from '../../benchmark/save'

const api = vi.hoisted(() => ({
  updated: vi.fn(),
  offline: vi.fn(),
  sync: vi.fn(),
  combined: vi.fn(),
  update: vi.fn(),
}))

vi.mock('@/modules/identity/store', async () => ({
  default: (await import('zustand')).create(() => ({
    currentUser: { id: 'reader' },
  })),
}))

vi.mock('@/modules/resume/adapters/indexeddb/mutations', () => ({
  updateOfflineResume: api.offline,
}))

vi.mock('@/modules/resume/adapters/automerge/document/sync', () => ({
  syncAutomergeDocument: api.sync,
}))

vi.mock('@/modules/optimization/adapters/ats', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@/modules/optimization/adapters/ats')
  >()),
  applyAtsSuggestions: api.update,
}))

vi.mock('@/modules/optimization/adapters/progress', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@/modules/optimization/adapters/progress')
  >()),
  saveWithProgress: api.combined,
}))

const button = (name: string) => screen.getByRole('button', { name })
const state = useAtsStore.getState

function show(resumeType: 'online' | 'offline', multiple = false) {
  const data = report()

  if (multiple)
    data.findings.medium.push(
      issue('email', '邮箱', 'old@example.test', 'new@example.test'),
    )

  useAtsStore.setState({
    selectedResumeId: data.resume_id,
    selectedResumeType: resumeType,
  })

  state().acceptReport(data)

  function Editor() {
    const [context, setContext] = useState<ResumeToolContext>(() => ({
      resumeId: data.resume_id,
      resumeType,
      resume,
      atsConfig: state().currentAtsConfig,
    }))

    return (
      <FormatterTool
        resumeContext={context}
        onResumeUpdated={(next) => {
          api.updated(next)
          setContext(next)
        }}
      />
    )
  }

  return render(
    <MemoryRouter>
      <Editor />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  api.update.mockImplementation(appliedFindings)
})

afterEach(() => {
  cleanup()
  state().resetReports()
  state().resetToolContext()
  useAtsStore.setState(useAtsStore.getInitialState())
  vi.resetAllMocks()
})

it('手动修改后离线简历已写而报告失败，重试只同步报告，保留实际写入内容', async () => {
  api.sync.mockImplementationOnce(async () => ({
    basics: { ...resume.basics, name: '林澄' },
  }))

  api.update.mockRejectedValueOnce(new Error('报告暂不可用'))

  show('online')
  fireEvent.click(button('编辑'))

  const input = screen.getByRole('textbox')

  fireEvent.change(input, { target: { value: '林' } })
  expect(button('保存到简历')).toBeDisabled()
  fireEvent.change(input, { target: { value: '林澄' } })
  fireEvent.click(button('保存到简历'))

  expect(await screen.findByRole('alert')).toHaveTextContent(
    '报告未同步，请核对正文后重试',
  )

  const read = () =>
    state().currentAtsConfig?.findings.high[0].fix.suggestions[0]

  expect(read()).toMatchObject({ after: '林云', fixed: false })

  expect(
    state().appliedSuggestionDrafts(state().currentAtsConfig)?.['name:0'],
  ).toMatchObject({ after: '林澄', fixed: false })

  expect(api.update).toHaveBeenCalledOnce()
  fireEvent.click(button('同步报告'))
  expect(await screen.findByText('已保存到简历')).toBeInTheDocument()
  expect(api.update).toHaveBeenCalledTimes(2)

  expect(api.update.mock.calls[1][1]).toEqual([
    expect.objectContaining({
      id: 'name',
      after: '林澄',
      expected: expect.objectContaining({ after: '林云' }),
    }),
  ])

  expect(api.sync).toHaveBeenCalledOnce()
  expect(read()).toMatchObject({ after: '林澄', fixed: true })
})

it('批量编辑允许全选及取消，离线保存基于最新数据，仅返回变动的栏目', async () => {
  let patch: Partial<typeof resume> | undefined

  api.offline.mockImplementationOnce(async (_, write) => {
    patch = write({
      ...resume,
      basics: { ...resume.basics, phone: '保留最新联系方式' },
    })
  })

  show('offline', true)
  fireEvent.click(button('多选'))
  expect(button('应用所选修改')).toBeDisabled()
  fireEvent.click(button('全选可用项'))
  expect(screen.getByText('已选 2 处')).toBeInTheDocument()
  fireEvent.click(button('取消全选'))
  fireEvent.click(screen.getByRole('checkbox', { name: '选择核对姓名' }))
  expect(screen.getByText('已选 1 处')).toBeInTheDocument()
  fireEvent.click(button('全选可用项'))
  fireEvent.click(button('应用所选修改'))
  expect(await screen.findByText('已保存到简历')).toBeInTheDocument()
  expect(Object.keys(patch!)).toEqual(['basics'])
  expect(api.updated).toHaveBeenCalledOnce()

  expect(patch?.basics).toMatchObject({
    name: '林云',
    email: 'new@example.test',
    phone: '保留最新联系方式',
  })

  expect(api.sync).not.toHaveBeenCalled()
})

it('离线实际内容已变则中止，不更新报告', async () => {
  api.offline.mockImplementationOnce(async (_, write) =>
    write({ ...resume, basics: { ...resume.basics, name: '已更新' } }),
  )

  show('offline')
  fireEvent.click(button('应用修改'))

  expect(await screen.findByRole('alert')).toHaveTextContent(
    '要修改的字段已发生变化',
  )

  expect(api.update).not.toHaveBeenCalled()

  expect(
    state().currentAtsConfig?.findings.high[0].fix.suggestions[0].fixed,
  ).toBe(false)
})

it('大段修改对照标记整段增删，内容相同时展示完整原文和结果', () => {
  const original = issue('name', '姓名', '甲'.repeat(150), '乙'.repeat(150)).fix
    .suggestions[0]

  const { container, rerender } = render(<TextChanges suggestion={original} />)

  expect(container.querySelector('del')).toHaveTextContent('甲'.repeat(150))
  expect(container.querySelector('ins')).toHaveTextContent('乙'.repeat(150))
  rerender(<TextChanges suggestion={{ ...original, after: original.before }} />)
  expect(screen.getByText('检测时的原文')).toBeInTheDocument()
  expect(screen.getByText('修改后')).toBeInTheDocument()
})

it('离线经历写回校验条目标识和原文，写入期间切换简历不覆盖当前上下文', async () => {
  const local = normalizeResumeFormData({
    work_experience: { items: [{ companyName: '甲', workInfo: '原文' }] },
  })

  const context = {
    resumeId: 'local',
    resumeType: 'offline',
    resume: local,
    atsConfig: null,
  } as const

  const [entry] = experienceFields(local)
  const save = () => saveExperience(entry, entry.html, '新内容', context)
  const active = { ...context, resumeId: 'second' }

  useAtsStore.setState({
    selectedResumeId: context.resumeId,
    selectedResumeType: context.resumeType,
  })

  state().setAdvancedToolResumeContext(context)

  api.offline.mockImplementationOnce(async (_, write) =>
    write({
      ...local,
      work_experience: {
        items: [{ companyName: '乙', workInfo: entry.html, entryId: 'other' }],
      },
    }),
  )

  await expect(save()).rejects.toThrow('经历已变化')

  api.offline.mockImplementationOnce(async (_, write) => {
    expect(write(local).work_experience.items[0]).toMatchObject({
      entryId: entry.entryId,
      workInfo: '新内容',
    })

    useAtsStore.setState({ selectedResumeId: active.resumeId })
    state().setAdvancedToolResumeContext(active)
  })

  expect(await save()).toBe(false)
  expect(state().getAdvancedToolResumeContext()).toEqual(active)
})

it('云端经历保存先更新版本时，仍用本次保存结果更新预览并结束改写', async () => {
  const original = normalizeResumeFormData({
    work_experience: { items: [{ companyName: '甲', workInfo: '原文' }] },
  })

  const [entry] = experienceFields(original)

  const context = {
    resumeId: 'resume',
    resumeType: 'online',
    resume: original,
    atsConfig: null,
  } as const

  useAtsStore.setState({
    selectedResumeId: context.resumeId,
    selectedResumeType: context.resumeType,
  })

  state().setAdvancedToolResumeContext(context)

  api.sync.mockImplementationOnce(async () => {
    notifyResumeReadChanged('resume', {
      owner: 'reader',
      label: { resume_id: 'resume', display_name: '简历', updated_at: 'v2' },
    })

    return {
      work_experience: {
        ...original.work_experience,
        items: [{ ...original.work_experience.items[0], workInfo: '新内容' }],
      },
    }
  })

  await expect(
    saveExperience(entry, entry.html, '新内容', context),
  ).resolves.toBe(true)

  expect(
    state().getAdvancedToolResumeContext()?.resume.work_experience.items[0]
      .workInfo,
  ).toBe('新内容')
})
