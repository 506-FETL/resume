// @vitest-environment jsdom
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  cleanup,
  within,
} from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, it, expect, vi } from 'vitest'
import {
  appliedFindings,
  issue,
  report,
  resume,
} from '../../../__SPEC__/fixture'
import store from '../../../store'
import { useIssueSave } from '../../../hooks/use-issue-save'
import { reviewIssues } from '../source-document/utils'
import IssueAnalysis from '..'
import SourceDocument from '../source-document'
import { normalizeResumeFormData } from '@/modules/resume/contracts/schema/normalize'

const api = vi.hoisted(() => ({
  fetch: vi.fn(),
  update: vi.fn(),
  sync: vi.fn(),
  pending: vi.fn(),
  reload: vi.fn(),
  recover: vi.fn(),
  saveWithProgress: vi.fn(),
  mobile: vi.fn(() => false),
  scroll: vi.fn(),
}))

vi.mock('@/store/user', async () => ({
  default: (await import('zustand')).create(() => ({
    currentUser: { id: 'reader' },
  })),
}))

vi.mock('@/hooks/viewport/use-mobile', () => ({ useIsMobile: api.mobile }))

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: () => true,
}))

vi.mock('../../../utils/resume-data', () => ({
  fetchResumeDataForAnalysis: api.fetch,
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

vi.mock('@/composition/optimization/reports', () => ({
  readLatestAtsSelection: api.reload,
}))

vi.mock('@/modules/optimization/adapters/progress', () => ({
  readPendingProgress: api.pending,
  recoverProgress: api.recover,
  saveWithProgress: api.saveWithProgress,
}))

const descriptor = Object.getOwnPropertyDescriptor(
  HTMLElement.prototype,
  'scrollTo',
)

const state = store.getState
const button = (name: string | RegExp) => screen.getByRole('button', { name })

function commitBasics(basics: typeof resume.basics, pending = false) {
  if (pending)
    api.saveWithProgress.mockResolvedValueOnce({
      data: {},
      error: null,
      progress: { status: 'pending' },
    })

  api.sync.mockImplementationOnce(async (_resolve, _id, _plan, commit) => {
    await commit({ p_user_id: 'reader', p_resume_id: 'resume' })

    return { basics }
  })
}

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
    configurable: true,
    value: api.scroll,
  })

  const data = report()

  data.findings.medium.push(
    issue('email', '邮箱', 'old@example.test', 'new@example.test'),
  )

  const email = data.findings.medium[0]

  email.why.evidence = [
    { text: 'old', rawValue: 'old@example.test', locate: email.locate },
  ]

  store.setState({
    selectedResumeId: 'resume',
    selectedResumeType: 'online',
    loading: false,
  })

  state().acceptReport(data)
  api.pending.mockResolvedValue([])

  api.saveWithProgress.mockImplementation(async (_input, report, changes) => ({
    data: {},
    error: null,
    progress: {
      status: 'saved',
      findings: await appliedFindings(report, changes),
    },
  }))

  api.update.mockImplementation(appliedFindings)
  api.fetch.mockResolvedValue(resume)
})

afterEach(() => {
  cleanup()

  if (descriptor)
    Object.defineProperty(HTMLElement.prototype, 'scrollTo', descriptor)
  else Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo')

  state().resetReports()
  state().resetToolContext()
  store.setState(store.getInitialState())
  vi.resetAllMocks()
})

it('从原文批注定位对应建议，取消后回焦标题，保存后切到下一项', async () => {
  render(
    <MemoryRouter>
      <IssueAnalysis />
    </MemoryRouter>,
  )

  const source = await screen.findByRole('button', { name: /邮箱，核对邮箱/ })

  fireEvent.click(source)

  const title = button(/^核对邮箱/)

  await waitFor(() => expect(title).toHaveFocus())
  expect(source).toHaveAttribute('aria-pressed', 'true')

  expect(api.scroll).toHaveBeenCalledWith(
    expect.objectContaining({ behavior: 'instant' }),
  )

  fireEvent.click(button('编辑'))

  const input = screen.getByRole('textbox')

  expect(input).toHaveValue('new@example.test')
  fireEvent.click(button('取消'))
  expect(title).toHaveFocus()
  fireEvent.click(button('编辑'))

  fireEvent.change(screen.getByRole('textbox'), {
    target: { value: 'changed@example.test' },
  })

  api.sync.mockImplementationOnce(async (_resolve, _id, plan, commit) => {
    expect(plan.keys).toEqual(['basics'])

    expect(plan.pending(resume)).toEqual([
      expect.objectContaining({
        path: ['basics', 'email'],
        before: 'old@example.test',
        after: 'changed@example.test',
      }),
    ])

    await commit({ p_user_id: 'reader', p_resume_id: 'resume' })

    return { basics: { ...resume.basics, email: 'changed@example.test' } }
  })

  fireEvent.click(button('应用修改'))
  await waitFor(() => expect(button(/^核对姓名/)).toHaveFocus())

  expect(api.sync).toHaveBeenCalledExactlyOnceWith(
    expect.any(Function),
    'resume',
    expect.objectContaining({ keys: ['basics'] }),
    expect.any(Function),
  )

  const changes = [
    expect.objectContaining({
      id: 'email',
      severity: 'medium',
      finding: 0,
      index: 0,
      after: 'changed@example.test',
      expected: expect.objectContaining({
        before: 'old@example.test',
        after: 'new@example.test',
      }),
    }),
  ]

  expect(api.saveWithProgress).toHaveBeenCalledExactlyOnceWith(
    { p_user_id: 'reader', p_resume_id: 'resume' },
    expect.objectContaining({ id: 1, user_id: 'reader' }),
    changes,
    expect.any(Function),
  )

  expect(api.update).not.toHaveBeenCalled()
  expect(screen.getByRole('tab', { name: /已处理 1/ })).toBeInTheDocument()
})

it('原文失败后阻止提交，重试成功再开放应用操作', async () => {
  api.fetch.mockRejectedValueOnce(new Error('读取超时'))

  render(
    <MemoryRouter>
      <IssueAnalysis />
    </MemoryRouter>,
  )

  expect(await screen.findByRole('alert')).toHaveTextContent('无法读取简历原文')
  expect(button('应用修改')).toBeDisabled()
  fireEvent.click(button('重试'))
  await waitFor(() => expect(button('应用修改')).toBeEnabled())
  expect(screen.queryByRole('alert')).toBeNull()
  expect(api.fetch).toHaveBeenCalledTimes(2)
})

it('窄屏可切换原文和已处理列表，空列表明确提示', async () => {
  api.mobile.mockReturnValue(true)

  render(
    <MemoryRouter>
      <IssueAnalysis />
    </MemoryRouter>,
  )

  const tabs = within(screen.getByRole('tablist', { name: '对照内容' }))
  const source = tabs.getByRole('tab', { name: '简历原文' })

  fireEvent.mouseDown(source, { button: 0 })
  expect(source).toHaveAttribute('aria-selected', 'true')
  fireEvent.mouseDown(tabs.getByRole('tab', { name: /已处理/ }), { button: 0 })
  expect(await screen.findByText('还没有已处理的问题')).toBeInTheDocument()
})

it('缺少原文、原文变化或仍有待补充内容时拒绝写入', async () => {
  const data = state().currentAtsConfig!
  const [target] = reviewIssues(data.findings)
  const [change] = target.finding.fix.suggestions
  const saved = vi.fn()
  const { result } = renderHook(() => useIssueSave(target, saved))

  await act(() => result.current.apply([change]))
  expect(result.current.error).toMatch(/重新加载/)

  state().setAdvancedToolResumeContext({
    resumeId: 'resume',
    resumeType: 'online',
    atsConfig: data,
    resume,
  })

  await act(() => result.current.apply([{ ...change, before: '不同原文' }]))
  expect(result.current.error).toMatch(/原文已变化/)
  await act(() => result.current.apply([{ ...change, after: '待补充：姓名' }]))
  expect(result.current.error).toMatch(/请先补全/)
  expect(result.current.saving).toBe(false)
  expect(api.sync).not.toHaveBeenCalled()
  expect(saved).not.toHaveBeenCalled()
})

it('原文无内容时展示空状态，经历按日期和段落显示，隐藏内容排除', () => {
  const view = (content: typeof resume) => (
    <SourceDocument
      resume={content}
      visible
      issues={[]}
      active={undefined}
      onSelect={vi.fn()}
    />
  )

  const { rerender, container } = render(view(normalizeResumeFormData({})))

  expect(screen.getByText('简历还没有正文')).toBeInTheDocument()

  rerender(
    view(
      normalizeResumeFormData({
        basics: { birthMonth: '2002-02' },
        work_experience: {
          items: [
            {
              companyName: '研发中心',
              workDuration: ['2022-01', '至今'],
              workInfo: '<p>主导开发</p>',
            },
            { companyName: '隐藏经历', hidden: true },
          ],
        },
      }),
    ),
  )

  expect(container).toHaveTextContent('研发中心')
  expect(container).toHaveTextContent('2022.01 – 至今')
  expect(container).toHaveTextContent('主导开发')
  expect(container).not.toHaveTextContent('隐藏经历')
})

it('正文长段落仅强调证据原句，点击时回传关联的问题标识', () => {
  const data = report()
  const item = data.findings.high[0]

  const locate = {
    ...item.locate,
    path: 'work_experience.items.0.workInfo',
    fieldLabel: '工作内容',
  }

  item.why.evidence = [
    { locate, text: '主导开发', rawValue: '参与设计，主导开发。' },
  ]

  const issues = reviewIssues(data.findings)
  const onSelect = vi.fn()

  const resume = normalizeResumeFormData({
    work_experience: { items: [{ workInfo: '<p>参与设计，主导开发。</p>' }] },
  })

  const { container } = render(
    <SourceDocument
      issues={issues}
      active={issues[0]}
      resume={resume}
      visible
      onSelect={onSelect}
    />,
  )

  const selected = container.querySelector('mark')

  expect(selected).toHaveTextContent(/^主导开发$/)
  fireEvent.click(selected!)
  expect(onSelect).toHaveBeenCalledWith(issues[0].id)
})

it('正文已保存、报告补记中断后重新进入，用户确认前不自动补记，确认后只提交仍可核实的回执', async () => {
  const first = state().currentAtsConfig!
  const [suggestion] = first.findings.high[0].fix.suggestions
  const edited = { ...resume, basics: { ...resume.basics, name: '林澄' } }

  commitBasics(edited.basics, true)

  expect(
    await state().adoptSuggestions(
      { resumeId: 'resume', resumeType: 'online', resume },
      first,
      { 'name:0': { ...suggestion, after: '林澄' } },
      vi.fn(),
    ),
  ).toMatchObject({ status: 'report-pending' })

  expect(state().appliedSuggestionDrafts(first)?.['name:0'].after).toBe('林澄')

  state().resetReports()
  state().resetToolContext()
  store.setState({ selectedResumeId: 'resume', selectedResumeType: 'online' })
  state().acceptReport(report())

  const reloaded = state().currentAtsConfig!

  expect(state().appliedSuggestionDrafts(reloaded)).toBeUndefined()
  api.fetch.mockResolvedValue(edited)

  const ticket = crypto.randomUUID()

  api.pending.mockResolvedValueOnce([
    { ticket, title: '核对姓名', available: true },
    { ticket: crypto.randomUUID(), title: '旧条目', available: false },
  ])

  const saved = structuredClone(reloaded.findings)

  Object.assign(saved.high[0].fix.suggestions[0], {
    after: '林澄',
    fixed: true,
  })

  api.recover.mockResolvedValueOnce(saved)

  render(
    <MemoryRouter>
      <IssueAnalysis />
    </MemoryRouter>,
  )

  const confirm = await screen.findByRole('button', { name: '确认补记到报告' })

  expect(screen.getByText(/部分原文已变化/)).toBeInTheDocument()
  expect(api.pending).toHaveBeenCalledWith(reloaded)
  expect(api.recover).not.toHaveBeenCalled()

  expect(
    state().currentAtsConfig?.findings.high[0].fix.suggestions[0].fixed,
  ).toBe(false)

  fireEvent.click(confirm)

  await waitFor(() =>
    expect(screen.queryByRole('button', { name: '确认补记到报告' })).toBeNull(),
  )

  expect(api.recover).toHaveBeenCalledExactlyOnceWith(reloaded, [ticket])

  expect(
    state().currentAtsConfig?.findings.high[0].fix.suggestions[0],
  ).toMatchObject({ after: '林澄', fixed: true })

  expect(api.sync).toHaveBeenCalledOnce()
  expect(api.update).not.toHaveBeenCalled()
})

it('补记查询失败先重读报告再检查待办，不提交正文或补记不可用的条目', async () => {
  api.reload.mockResolvedValueOnce({ report: report(), resume: null })

  api.pending
    .mockRejectedValueOnce(Error('离线'))
    .mockResolvedValueOnce([
      { ticket: crypto.randomUUID(), title: '已变更', available: false },
    ])

  render(
    <MemoryRouter>
      <IssueAnalysis />
    </MemoryRouter>,
  )

  fireEvent.click(await screen.findByRole('button', { name: '重新核对' }))
  expect(await screen.findByText(/部分原文已变化/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '确认补记到报告' })).toBeNull()
  expect(api.reload).toHaveBeenCalledExactlyOnceWith('resume')
  expect(api.pending).toHaveBeenCalledTimes(2)

  expect(api.reload.mock.invocationCallOrder[0]).toBeLessThan(
    api.pending.mock.invocationCallOrder[1],
  )

  expect(api.recover).not.toHaveBeenCalled()
  expect(api.sync).not.toHaveBeenCalled()
})

it('补记已完成但确认响应中断，重新核对直接显示报告中的进度，不重复提交', async () => {
  const next = report()

  next.findings.high[0].fix.suggestions[0].fixed = true

  api.pending.mockResolvedValueOnce([
    { ticket: crypto.randomUUID(), title: '核对姓名', available: true },
  ])

  api.recover.mockRejectedValueOnce(Error('确认响应丢失'))
  api.reload.mockResolvedValueOnce({ report: next, resume: null })

  render(
    <MemoryRouter>
      <IssueAnalysis />
    </MemoryRouter>,
  )

  fireEvent.click(await screen.findByRole('button', { name: '确认补记到报告' }))
  fireEvent.click(await screen.findByRole('button', { name: '重新核对' }))

  expect(
    await screen.findByRole('tab', { name: /已处理 1/ }),
  ).toBeInTheDocument()

  expect(api.recover).toHaveBeenCalledOnce()
  expect(api.reload).toHaveBeenCalledExactlyOnceWith('resume')
  expect(api.sync).not.toHaveBeenCalled()
  expect(api.update).not.toHaveBeenCalled()
})

it('同一问题中部分建议已完成，应用剩余建议时保留报告中的原下标', async () => {
  const mixed = report()

  const [already] = issue(
    'email',
    '邮箱',
    'prior@example.test',
    'old@example.test',
  ).fix.suggestions

  mixed.findings.high[0].fix.suggestions.unshift({ ...already, fixed: true })
  state().acceptReport(mixed)
  commitBasics({ ...resume.basics, name: '林云' })

  render(
    <MemoryRouter>
      <IssueAnalysis />
    </MemoryRouter>,
  )

  await waitFor(() => expect(button('应用修改')).toBeEnabled())
  fireEvent.click(button('应用修改'))

  await waitFor(() =>
    expect(
      state().currentAtsConfig?.findings.high[0].fix.suggestions.map(
        (s) => s.fixed,
      ),
    ).toEqual([true, true]),
  )

  expect(api.sync.mock.calls[0][2].pending(resume)).toEqual([
    expect.objectContaining({ path: ['basics', 'name'], after: '林云' }),
  ])

  expect(api.update).not.toHaveBeenCalled()

  expect(api.saveWithProgress).toHaveBeenCalledExactlyOnceWith(
    { p_user_id: 'reader', p_resume_id: 'resume' },
    expect.objectContaining({ id: 1 }),
    [
      expect.objectContaining({
        severity: 'high',
        finding: 0,
        index: 1,
        id: 'name',
        after: '林云',
      }),
    ],
    expect.any(Function),
  )
})

it('内联修改已写入正文但报告失败，留在当前页面即可确认补记', async () => {
  const ticket = crypto.randomUUID()

  api.pending
    .mockResolvedValueOnce([])
    .mockResolvedValue([{ ticket, title: '核对姓名', available: true }])

  commitBasics({ ...resume.basics, name: '林澄' }, true)
  api.reload.mockResolvedValueOnce({ report: report(), resume: null })

  render(
    <MemoryRouter>
      <IssueAnalysis />
    </MemoryRouter>,
  )

  await waitFor(() => expect(button('应用修改')).toBeEnabled())
  fireEvent.click(button('编辑'))
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '林澄' } })
  fireEvent.click(button('应用修改'))

  expect(
    await screen.findByRole('button', { name: '确认补记到报告' }),
  ).toBeEnabled()

  expect(api.recover).not.toHaveBeenCalled()
  expect(api.reload).toHaveBeenCalledExactlyOnceWith('resume')
  expect(api.sync).toHaveBeenCalledOnce()
  expect(api.update).not.toHaveBeenCalled()
})
