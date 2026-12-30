// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createCompany, extractJobProfile } from '@/composition/tracker/jobs'
import { readCompanyMembers } from '@/store/tracker/company-reads'
import type { ViewMode } from '@/modules/tracker/contracts/jobs'
import useUserStore, { type SupabaseUser } from '@/store/user'
import useTrackerStore from '../../../../store'
import { INITIAL_FORM_DATA } from '../types'
import { useAddJob } from '../use-add-job'
import { buildJobPayload } from '../utils'
import AddJobDrawer from '..'

vi.mock('@/store/tracker/company-reads', async (original) => ({
  ...(await original<typeof import('@/store/tracker/company-reads')>()),
  readCompanyMembers: vi.fn(),
}))

vi.mock('@/composition/tracker/jobs', async (original) => ({
  ...(await original<typeof import('@/composition/tracker/jobs')>()),
  createCompany: vi.fn(),
  extractJobProfile: vi.fn(),
}))

const get = useTrackerStore.getState

const ready = {
  ...INITIAL_FORM_DATA,
  company: '青山科技',
  companyConfirmed: true,
  position: '开发工程师',
  company_logo: 'domain:example.com',
  recruitment_batch: '下一批',
}

const saved = {
  ...buildJobPayload(ready),
  id: 'job-1',
  tracker_company_id: 'company-1',
  user_id: 'test',
  created_at: '2026-01-01',
  updated_at: '2026-01-01',
  focused_at: null,
  workflow_revision: 0,
}

function Workspace({
  view = 'board',
  slot = true,
}: {
  view?: ViewMode
  slot?: boolean
}) {
  const open = useTrackerStore((state) => state.addDrawerOpen)
  const quick = useTrackerStore((state) => state.quickAdd)

  return (
    <>
      {slot && (
        <div
          data-testid='quick'
          id={
            view === 'board'
              ? 'tracker-quick-slot-screen'
              : 'tracker-quick-slot-list'
          }
        />
      )}
      {open && (
        <AddJobDrawer embedded={view} quick={quick ? view : undefined} />
      )}
    </>
  )
}

const user = { id: 'test' } as SupabaseUser

beforeEach(() => {
  useUserStore.getState().setCurrentUser(user)
  vi.mocked(createCompany).mockResolvedValue(saved)
  vi.mocked(readCompanyMembers).mockResolvedValue([])

  useTrackerStore.setState({
    companyOptionsComplete: true,
    companiesInitialized: true,
    loadCompanyHints: vi.fn(),
    prependJob: vi.fn(),
    openJobDrawer: vi.fn(),
    requestSubmission: vi.fn().mockResolvedValue(undefined),
  })
})

afterEach(() => {
  cleanup()
  useUserStore.getState().setCurrentUser(null)
  useTrackerStore.setState(useTrackerStore.getInitialState(), true)
  vi.clearAllMocks()
})

it('首次填写只展开选中的分区，粘贴原文后说明在线提取的数据去向', async () => {
  const user = userEvent.setup()

  render(<AddJobDrawer inline />)

  for (const name of ['职位名称', '公司名称']) {
    expect(screen.getByRole('combobox', { name })).toBeRequired()
  }

  expect(screen.queryByLabelText('职位描述（选填）')).toBeNull()
  await user.click(screen.getByRole('button', { name: '粘贴职位描述' }))

  const extract = screen.getByRole('button', { name: '提取职位信息' })

  expect(extract).toBeDisabled()
  await user.type(screen.getByLabelText('职位描述（选填）'), '参与产品研发')
  expect(extract).toBeEnabled()

  expect(extract).toHaveAccessibleDescription(
    '提取时会将职位描述发送到在线识别服务。',
  )

  expect(screen.queryByLabelText('工作地点')).toBeNull()
  expect(extractJobProfile).not.toHaveBeenCalled()
})

it.each(['board', 'list'] as const)(
  '%s 填入示例只更新原文，焦点转到提取按钮',
  async (view) => {
    const user = userEvent.setup()

    get().openAddDrawer()
    render(<Workspace view={view} />)

    await user.click(screen.getByRole('button', { name: '填入示例' }))
    expect(get().addDraft?.jd_text).toContain('任职要求')

    await waitFor(() =>
      expect(screen.getByRole('button', { name: '提取信息' })).toHaveFocus(),
    )

    expect(screen.queryByRole('button', { name: '填入示例' })).toBeNull()
    expect(extractJobProfile).not.toHaveBeenCalled()
  },
)

it('快记可以等收起的列展开，补充详情、收起和重开均沿用输入，取消清空', async () => {
  const user = userEvent.setup()

  get().openQuickAdd('screen')

  const { rerender } = render(<Workspace slot={false} />)

  expect(screen.queryByRole('dialog')).toBeNull()
  rerender(<Workspace />)

  const card = await within(screen.getByTestId('quick')).findByRole('dialog')
  const position = within(card).getByRole('combobox', { name: '职位名称' })

  expect(position).toHaveFocus()
  await user.type(position, ready.position)
  await user.tab()

  const company = within(card).getByRole('combobox', { name: '公司名称' })

  await user.type(company, ready.company)
  await user.keyboard('{ArrowDown}{Enter}')
  expect(get().addDraft).toMatchObject({ companyConfirmed: true })
  await user.click(within(card).getByRole('button', { name: '补充详情' }))

  const status = screen.getByRole('combobox', { name: '申请状态' })
  const jd = screen.getByLabelText('职位描述')

  expect(status).toHaveTextContent('筛选中')
  expect(jd).toHaveFocus()
  await user.type(jd, '负责产品研发')
  await user.click(screen.getByRole('button', { name: '收起草稿' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  act(() => get().openAddDrawer())
  expect(screen.getByLabelText('职位描述')).toHaveValue('负责产品研发')
  expect(screen.getByLabelText('公司名称')).toHaveValue(ready.company)
  expect(screen.getByLabelText('职位名称')).toHaveValue(ready.position)
  await user.click(screen.getByRole('button', { name: '取消' }))
  expect(get().addDraft).toBeNull()
  expect(createCompany).not.toHaveBeenCalled()
})

it('快记职位回车跳到公司，回车选中候选后 Ctrl+Enter 只提交一次', async () => {
  const user = userEvent.setup()

  get().openQuickAdd()
  render(<Workspace view='list' />)

  const position = screen.getByLabelText('职位名称')
  const company = screen.getByLabelText('公司名称')

  await user.type(position, '云杉项目开发工程师')
  expect(position).toHaveAttribute('aria-expanded', 'false')
  await user.keyboard('{Enter}')
  expect(company).toHaveFocus()
  await user.type(company, ready.company)
  await user.keyboard('{ArrowDown}{Enter}')
  expect(get().addDraft).toMatchObject({ companyConfirmed: true })
  expect(createCompany).not.toHaveBeenCalled()
  await user.keyboard('{Control>}{Enter}{/Control}')
  await waitFor(() => expect(createCompany).toHaveBeenCalledTimes(1))
})

it('列表快记不允许未确认的公司，Esc 收起后可继续填写', async () => {
  const user = userEvent.setup()

  get().openQuickAdd()
  render(<Workspace view='list' />)

  const position = screen.getByLabelText('职位名称')
  const company = screen.getByLabelText('公司名称')

  fireEvent.keyDown(position, { key: 'Enter', isComposing: true })
  expect(position).toHaveFocus()
  fireEvent.change(position, { target: { value: ready.position } })
  await user.type(company, ready.company)
  await user.keyboard('{Escape}')

  expect(get().quickAdd).toBe(true)
  await user.click(screen.getByRole('button', { name: '添加' }))
  expect(company).toHaveFocus()
  expect(createCompany).not.toHaveBeenCalled()
  await user.keyboard('{Escape}')
  expect(get().addDrawerOpen).toBe(false)

  expect(get().addDraft).toMatchObject({
    position: ready.position,
    company: ready.company,
    companyConfirmed: false,
  })
})

it.each([true, false])(
  '选择已投递先保存，再打开投递表单，快记 %s',
  async (quick) => {
    useTrackerStore.setState({
      addDraft: { ...ready, resume_id: 'cv-1', resumeLabel: '准备版' },
    })

    if (quick) get().openQuickAdd('applied')
    else get().openAddDrawer(undefined, 'applied')

    render(<Workspace view='list' />)

    fireEvent.click(
      screen.getByRole('button', { name: quick ? '添加' : '添加职位' }),
    )

    await waitFor(() =>
      expect(get().requestSubmission).toHaveBeenCalledWith(saved.id),
    )

    expect(createCompany).toHaveBeenCalledTimes(1)

    expect(vi.mocked(createCompany).mock.calls[0][0]).toMatchObject({
      status: 'saved',
      company_logo: ready.company_logo,
      resume_id: 'cv-1',
      stage_details: expect.arrayContaining([
        expect.objectContaining({ stage: 'saved', status: '进行中' }),
        expect.objectContaining({
          stage: 'applied',
          status: '待处理',
          start_date: null,
        }),
      ]),
    })

    expect(get().prependJob).toHaveBeenCalledWith(
      saved,
      expect.objectContaining({ userId: 'test' }),
    )

    expect(get().openJobDrawer).toHaveBeenCalledWith(saved)
    expect(get().addDraft).toBeNull()
  },
)

it('查重和创建共用一次提交，切换快记后失败仍能用原草稿重试', async () => {
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
  let release!: () => void

  const waiting = new Promise<void>((resolve) => {
    release = resolve
  })

  vi.mocked(readCompanyMembers).mockImplementationOnce(async () => {
    await waiting

    return []
  })

  vi.mocked(createCompany).mockRejectedValueOnce(new Error('提交失败'))

  const draft = { ...ready, tracker_company_id: saved.tracker_company_id }

  useTrackerStore.setState({ addDraft: draft })
  get().openAddDrawer()

  const { result } = renderHook(() => useAddJob(false, true))
  let requests!: Promise<void[]>

  act(() => {
    requests = Promise.all([
      result.current.handleSubmit(),
      result.current.handleSubmit(),
    ])

    get().closeAddDrawer()
    get().openQuickAdd('screen')
  })

  expect(result.current.submitting).toBe(true)
  expect(result.current.formData).toEqual(draft)
  expect(readCompanyMembers).toHaveBeenCalledTimes(1)

  await act(async () => {
    release()
    await requests
  })

  logged.mockRestore()
  expect(result.current.submitting).toBe(false)
  expect(get().addDraft).toEqual(draft)
  expect(get().prependJob).not.toHaveBeenCalled()
  await act(() => result.current.handleSubmit())
  expect(createCompany).toHaveBeenCalledTimes(2)
  expect(get().prependJob).toHaveBeenCalledTimes(1)
  expect(get().addDraft).toBeNull()
})

it('检查重复岗位与创建失败后保留草稿，再次提交只写一次', async () => {
  const logged = vi.spyOn(console, 'error').mockImplementationOnce(() => {})

  vi.mocked(createCompany).mockRejectedValueOnce(new Error('提交失败'))
  vi.mocked(readCompanyMembers).mockResolvedValueOnce([saved])

  useTrackerStore.setState({
    addDraft: { ...ready, tracker_company_id: saved.tracker_company_id },
  })

  get().openAddDrawer()

  const { result } = renderHook(() => useAddJob(false, true))

  await act(() => result.current.handleSubmit())
  expect(result.current.duplicateId).toBe(saved.id)
  expect(createCompany).not.toHaveBeenCalled()

  act(() => result.current.handleOpenChange(false))
  expect(get().addDrawerOpen).toBe(true)
  expect(get().addDraft?.position).toBe(ready.position)

  act(() => {
    result.current.setDuplicateId(null)
    result.current.handleChange('recruitment_batch', '下一轮')
  })

  await act(() => result.current.handleSubmit())
  expect(logged).toHaveBeenCalledOnce()
  logged.mockRestore()
  expect(get().addDraft?.recruitment_batch).toBe('下一轮')
  expect(get().prependJob).not.toHaveBeenCalled()
  await act(() => result.current.handleSubmit())
  expect(get().prependJob).toHaveBeenCalledTimes(1)
  expect(get().addDraft).toBeNull()
})

it('JD 提取只填空白，保护手填内容与识别期间清空的字段，保留薪资原文', async () => {
  vi.mocked(extractJobProfile).mockResolvedValue({
    company: ready.company,
    position: '产品经理',
    location: '北京',
    source: '官网',
    salary: '22K – 35K',
  })

  get().openAddDrawer()

  const { result } = renderHook(() => useAddJob(false, true))

  act(() => {
    result.current.handleChange('position', ready.position)

    result.current.handleChange(
      'jd_text',
      '招聘批次：春招\n职位链接：https://example.com/careers',
    )
  })

  await act(async () => {
    const extraction = result.current.extract()

    result.current.handleChange('location', '成都')
    result.current.handleChange('location', '')
    await extraction
  })

  expect(result.current.formData).toMatchObject({
    company: ready.company,
    companyConfirmed: false,
    position: ready.position,
    location: '',
    salaryMin: '22',
    salaryMax: '35',
    recruitment_batch: '春招',
    job_url: 'https://example.com/careers',
  })

  expect(buildJobPayload(result.current.formData).salary).toBe('22K – 35K')
})

it('转岗按来源职位恢复，取消只清空当前转岗的草稿', () => {
  const other = { ...saved, id: 'job-2' }

  useTrackerStore.setState({ jobs: [saved, other], addDraft: ready })
  get().openAddDrawer(saved)

  const { result } = renderHook(() => useAddJob(false, true))

  act(() => result.current.handleChange('position', '项目经理'))
  act(() => get().closeAddDrawer())
  act(() => get().openAddDrawer(other))
  expect(result.current.formData.position).toBe('')
  act(() => result.current.handleChange('position', '测试工程师'))
  act(() => get().openAddDrawer(saved))
  expect(result.current.formData.position).toBe('项目经理')
  act(() => result.current.handleCancel())
  act(() => get().openAddDrawer(saved))
  expect(result.current.formData.position).toBe('')
  act(() => get().openAddDrawer(other))
  expect(result.current.formData.position).toBe('测试工程师')
  act(() => get().openAddDrawer())
  expect(result.current.formData).toEqual(ready)
})

it('转岗提交完成时只移除原转岗草稿，不关闭已打开的普通新增', async () => {
  useTrackerStore.setState({ jobs: [saved], addDraft: ready })
  get().openAddDrawer(saved)

  const { result } = renderHook(() => useAddJob(false, true))

  act(() => result.current.handleChange('position', '项目经理'))

  await act(async () => {
    const request = result.current.handleSubmit()

    get().closeAddDrawer()
    get().openAddDrawer()
    await request
  })

  expect(vi.mocked(createCompany).mock.calls[0][0]).toMatchObject({
    position: '项目经理',
    referred_from_job_id: saved.id,
  })

  expect(get().openJobDrawer).not.toHaveBeenCalled()
  expect(get().addDrawerOpen).toBe(true)
  expect(result.current.formData).toEqual(ready)
  act(() => get().openAddDrawer(saved))
  expect(result.current.formData.position).toBe('')
})

it('已收起草稿不随账号切换而恢复', () => {
  useTrackerStore.setState({ addDraft: ready, jobs: [saved] })
  get().openAddDrawer(saved)

  const { result } = renderHook(() => useAddJob(false, true))

  act(() => result.current.handleChange('position', '项目经理'))
  act(() => get().closeAddDrawer())

  act(() => {
    useUserStore.getState().setCurrentUser(null)
    useUserStore.getState().setCurrentUser(user)
    get().openAddDrawer()
  })

  expect(get().addDraft).toBeNull()
  act(() => get().openAddDrawer(saved))
  expect(result.current.formData.position).toBe('')
})

it('自由填写不在候选里的职位名称时，仍可打开补充详情', async () => {
  const user = userEvent.setup()

  get().openQuickAdd()
  render(<Workspace view='list' />)

  const position = screen.getByLabelText('职位名称')

  await user.type(position, '独立测试')
  expect(position).toHaveAttribute('aria-expanded', 'false')
  await user.click(screen.getByRole('button', { name: '补充详情' }))
  expect(screen.getByLabelText('职位名称')).toHaveValue('独立测试')
  expect(screen.getByLabelText('公司名称')).toHaveFocus()
})

it('在线提取失败可直接重试，空批次不会取到下一行的字段', async () => {
  vi.mocked(extractJobProfile)
    .mockRejectedValueOnce(new Error('提取失败'))
    .mockResolvedValueOnce({
      company: null,
      position: null,
      location: null,
      source: null,
      salary: '面议 · 14 薪',
    })

  get().openAddDrawer()

  const { result } = renderHook(() => useAddJob(false, true))

  act(() =>
    result.current.handleChange('jd_text', '招聘批次：\n来源：校园招聘'),
  )

  await act(() => result.current.extract())
  expect(result.current.extractError).toBeTruthy()
  await act(() => result.current.extract())
  expect(result.current.extractError).toBeNull()
  expect(result.current.formData.recruitment_batch).toBe('')
  expect(buildJobPayload(result.current.formData).salary).toBe('面议 · 14 薪')
})
