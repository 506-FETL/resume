// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, test, vi } from 'vitest'
import type {
  ApplicationStatus,
  JobApplication,
} from '@/modules/tracker/contracts/jobs'
import useUserStore, { type SupabaseUser } from '@/store/user'
import { JobFieldsConflict } from '@/modules/tracker/contracts/errors'
import { followUpPeriod } from '@/modules/tracker/contracts/follow-up'
import { transitionJobWorkflow } from '@/modules/tracker/domain/process/workflow'
import store from '../../../store'
import JobDrawer from '..'
import { StageMenu } from '../stage-menu'
import { job } from '../../../__SPEC__/board-fixture'

vi.mock('../stage-detail', () => ({
  default: ({ displayStage }: { displayStage: ApplicationStatus }) => (
    <span>阶段内容 {displayStage}</span>
  ),
}))

vi.mock('../document', () => ({
  ResumeSummary: () => null,
  default: () => <span>准备中的简历</span>,
}))

vi.mock('../../company-brand', () => ({ CompanyBrand: () => null }))

afterEach(() => {
  cleanup()
  useUserStore.getState().setCurrentUser(null)
  store.setState(store.getInitialState(), true)
})

function renderDrawer(
  embedded?: 'board' | 'list',
  status: ApplicationStatus = 'screen',
) {
  const user = userEvent.setup()

  const selectedJob: JobApplication = {
    ...job('demo', status),
    stage_details: [
      { stage: 'saved', status: '已完成', start_date: '2026-12-12', notes: '' },
      {
        stage: 'screen',
        status: '进行中',
        start_date: '2026-12-18',
        notes: '',
      },
    ],
    contacts: [],
    jd_text: '职位原文',
    has_submission: false,
  }

  const changeJobStatus = vi.fn(
    async (_id: string, stage: ApplicationStatus) => {
      store.setState({
        selectedJob: {
          ...transitionJobWorkflow(
            selectedJob,
            stage,
            '2026-12-19',
            () => 'round-1',
          ),
          workflow_revision: 2,
        },
      })
    },
  )

  const loadSubmissions = vi.fn().mockResolvedValue(undefined)

  store.setState({
    viewMode: embedded ?? 'list',
    queryPeriod: followUpPeriod(new Date()),
    drawerOpen: true,
    selectedJob,
    jobs: [selectedJob],
    loadSubmissions,
    changeJobStatus,
    flushWorkflow: vi.fn().mockResolvedValue(undefined),
  })

  render(
    <MemoryRouter>
      <JobDrawer embedded={embedded} />
    </MemoryRouter>,
  )

  return { user, changeJobStatus, loadSubmissions }
}

test('看板详情查看历史保留当前阶段，当前阶段菜单第一项直接推进', async () => {
  const { user, changeJobStatus, loadSubmissions } = renderDrawer('board')

  expect(screen.queryByRole('dialog')).toBeNull()

  expect(screen.getByRole('tab', { name: '阶段详情' })).toHaveAttribute(
    'aria-selected',
    'true',
  )

  expect(loadSubmissions).not.toHaveBeenCalled()

  const current = screen.getByRole('button', { name: '筛选中，当前阶段' })

  fireEvent.keyDown(current, { key: 'ArrowLeft' })
  expect(screen.getByRole('button', { name: '测评中，未进行' })).toHaveFocus()
  fireEvent.keyDown(current, { key: 'End' })
  expect(screen.getByRole('button', { name: '结果，选择结果' })).toHaveFocus()
  await user.click(screen.getByRole('button', { name: '已保存，已完成' }))

  expect(
    await screen.findByRole('button', { name: /返回当前阶段/ }),
  ).toBeVisible()

  expect(current).toHaveAttribute('aria-current', 'step')
  expect(changeJobStatus).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: '筛选中' }))

  const choices = screen.getAllByRole('menuitem')

  expect(choices[0]).toHaveTextContent('推进到笔试中')

  expect(
    choices.filter((row) => row.textContent?.includes('笔试中')),
  ).toHaveLength(1)

  await user.click(choices[0])

  await waitFor(() =>
    expect(changeJobStatus).toHaveBeenCalledWith('demo', 'written', {}, 1),
  )

  expect(screen.getByRole('button', { name: '笔试中，当前阶段' })).toBeVisible()
  expect(screen.queryByRole('button', { name: /返回当前阶段/ })).toBeNull()
})

test('结果只列两项，取消回到结果节点，确认后同步阶段按钮和结果', async () => {
  const { user, changeJobStatus } = renderDrawer('board')
  const result = screen.getByRole('button', { name: '结果，选择结果' })

  await user.click(result)

  expect(screen.getAllByRole('menuitem').map((row) => row.textContent)).toEqual(
    ['已录用', '已结束'],
  )

  await user.click(screen.getByRole('menuitem', { name: '已结束' }))

  const dialog = await screen.findByRole('alertdialog')

  await user.click(within(dialog).getByRole('button', { name: '取消' }))
  await waitFor(() => expect(result).toHaveFocus())
  expect(changeJobStatus).not.toHaveBeenCalled()
  await user.click(result)
  await user.click(screen.getByRole('menuitem', { name: '已录用' }))
  await user.click(await screen.findByRole('button', { name: '确认' }))

  await waitFor(() =>
    expect(changeJobStatus).toHaveBeenCalledWith('demo', 'offer', {}, 1),
  )

  expect(
    screen.getByRole('button', { name: '已录用，选择结果' }),
  ).toHaveAttribute('aria-current', 'step')

  expect(screen.getByRole('button', { name: '已录用' })).toBeVisible()
})

test('列表四页签切换，跟进记录提交失败时保留输入', async () => {
  const { user } = renderDrawer('list')

  expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
    '跟进动态',
    '职位描述',
    '阶段详情',
    '联系人与简历',
  ])

  expect(screen.getByRole('tab', { name: '跟进动态' })).toHaveAttribute(
    'aria-selected',
    'true',
  )

  const changeNotes = vi.fn().mockRejectedValue(new Error('保存失败'))

  act(() => store.setState({ changeNotes }))
  await user.click(screen.getByRole('button', { name: '添加跟进记录' }))

  const input = screen.getByRole('textbox', { name: '跟进记录' })

  await user.type(input, '需要保留的草稿{Enter}')

  expect(changeNotes).toHaveBeenCalledExactlyOnceWith('demo', {
    kind: 'add',
    text: '需要保留的草稿',
  })

  expect(input).toHaveValue('需要保留的草稿')
  await user.click(screen.getByRole('tab', { name: '职位描述' }))
  expect(await screen.findByText('职位原文')).toBeInTheDocument()
  await user.click(screen.getByRole('tab', { name: '联系人与简历' }))
  expect(await screen.findByText('准备中的简历')).toBeInTheDocument()
})

test('看板首次切换到已投递明确提醒原件限制，列表无快捷投递提醒', async () => {
  const user = userEvent.setup()
  const saved = job('saved')
  const onChange = vi.fn()

  const { rerender } = render(
    <StageMenu job={saved} onChange={onChange} board />,
  )

  await user.click(screen.getByRole('button', { name: '已保存' }))

  expect(
    screen.getByRole('menuitem', { name: /推进到已投递/ }),
  ).toHaveTextContent('之后不能补传简历原件')

  await user.keyboard('{Escape}')
  rerender(<StageMenu job={saved} onChange={onChange} />)
  await user.click(screen.getByRole('button', { name: '已保存' }))

  expect(
    screen.getByRole('menuitem', { name: /推进到已投递/ }),
  ).not.toHaveTextContent('不能补传')
})

test('看板详情可以改名或取消，并从更多菜单进入多选', async () => {
  const { user } = renderDrawer('board')
  const saveJobFields = vi.fn().mockResolvedValue(undefined)
  const selectBoardJobs = vi.fn()
  const closeJobDrawer = vi.fn()

  act(() => store.setState({ saveJobFields, selectBoardJobs, closeJobDrawer }))

  const rename = screen.getByRole('button', { name: '修改职位名称' })

  await user.click(rename)
  await user.keyboard('{Escape}')
  expect(saveJobFields).not.toHaveBeenCalled()
  expect(rename).toHaveFocus()
  await user.click(rename)

  const title = screen.getByRole('textbox', { name: '职位名称' })

  await user.clear(title)
  await user.type(title, '项目工程师{Enter}')

  expect(saveJobFields).toHaveBeenCalledExactlyOnceWith(
    'demo',
    { position: '项目工程师' },
    { position: '测试工程师' },
  )

  await waitFor(() => expect(rename).toHaveFocus())
  await user.click(screen.getByRole('button', { name: '更多操作' }))
  expect(screen.getByRole('menuitem', { name: '编辑信息' })).toBeVisible()
  await user.click(screen.getByRole('menuitem', { name: '选择此职位' }))
  await waitFor(() => expect(closeJobDrawer).toHaveBeenCalledOnce())
  expect(selectBoardJobs).toHaveBeenCalledWith(['demo'], true)
})

test('改名时收到别处更新，保留输入并按编辑前的名称核对', async () => {
  useUserStore.getState().setCurrentUser({ id: 'test' } as SupabaseUser)

  const { user } = renderDrawer('board')
  const original = store.getState().selectedJob!
  const save = vi.spyOn(store.getState(), 'saveJobFields')

  await user.click(screen.getByRole('button', { name: '修改职位名称' }))

  const title = screen.getByRole('textbox', { name: '职位名称' })

  await user.clear(title)
  await user.type(title, '项目工程师')

  const updated = { ...original, position: '另一窗口修改的职位' }

  act(() => store.setState({ jobs: [updated], selectedJob: updated }))
  await user.keyboard('{Enter}')

  expect(save).toHaveBeenCalledExactlyOnceWith(
    original.id,
    { position: '项目工程师' },
    { position: original.position },
  )

  await expect(save.mock.results[0].value).rejects.toBeInstanceOf(
    JobFieldsConflict,
  )

  await waitFor(() => expect(title).not.toHaveAttribute('readonly'))
  expect(title).toHaveValue('项目工程师')
  expect(store.getState().selectedJob?.position).toBe(updated.position)
  await user.keyboard('{Escape}')
  expect(screen.getByRole('heading', { name: updated.position })).toBeVisible()
})

test('查看历史时，阶段写入失败保留当前位置，收到新阶段的回执才返回当前阶段', async () => {
  const { user } = renderDrawer('board')
  const original = store.getState().selectedJob!

  const optimistic = transitionJobWorkflow(
    original,
    'written',
    '2026-12-19',
    () => 'round-1',
  )

  const back = () => screen.queryByRole('button', { name: /返回当前阶段/ })

  await user.click(screen.getByRole('button', { name: '已保存，已完成' }))
  expect(back()).toBeVisible()

  act(() => store.setState({ selectedJob: optimistic }))
  expect(back()).toBeVisible()
  act(() => store.setState({ selectedJob: original }))
  expect(back()).toBeVisible()

  const edited = { ...original, workflow_revision: 2 }

  act(() => store.setState({ selectedJob: edited }))
  expect(back()).toBeVisible()

  act(() =>
    store.setState({ selectedJob: { ...optimistic, workflow_revision: 3 } }),
  )

  expect(back()).toBeNull()
})

test('系统记录保留在时间线，只有手写笔记可编辑、删除和批量选择', async () => {
  const { user } = renderDrawer('list')
  const original = store.getState().selectedJob!
  const at = '2026-12-19T08:30:00Z'

  const changed: JobApplication = {
    ...original,
    activities: [
      {
        id: 'moved',
        type: 'status_change',
        label: '旧阶段',
        from_stage: 'assessment',
        to_stage: 'screen',
        at,
      },
      { id: 'memo', type: 'note', label: '明天回电', at },
    ],
  }

  act(() => store.setState({ selectedJob: changed }))

  await waitFor(() =>
    expect(screen.getByText('推进到「筛选中」')).toBeVisible(),
  )

  expect(screen.getAllByRole('button', { name: '编辑记录' })).toHaveLength(1)
  expect(screen.getAllByRole('button', { name: '删除记录' })).toHaveLength(1)
  await user.click(screen.getByRole('button', { name: '批量选择记录' }))
  await user.click(screen.getByRole('checkbox', { name: '全选' }))
  expect(screen.getByText('已选 1 条')).toBeVisible()
  expect(screen.getByRole('checkbox', { name: /明天回电/ })).toBeChecked()
})

test('抽屉按 Esc 依次收起职位候选、退出编辑并回焦，最后关闭详情', async () => {
  const { user } = renderDrawer()

  await user.click(screen.getByRole('button', { name: '编辑信息' }))

  const position = await screen.findByRole('combobox', { name: /职位名称/ })

  await user.click(position)
  await user.clear(position)
  await user.type(position, '设计')
  expect(position).toHaveAttribute('aria-expanded', 'true')

  await user.keyboard('{Escape}')
  expect(position).toHaveAttribute('aria-expanded', 'false')
  expect(position).toHaveValue('设计')
  expect(store.getState().drawerOpen).toBe(true)

  await user.keyboard('{Escape}')

  const edit = await screen.findByRole('button', { name: '编辑信息' })

  expect(edit).toHaveFocus()
  expect(store.getState().drawerOpen).toBe(true)

  await user.keyboard('{Escape}')
  expect(store.getState().drawerOpen).toBe(false)
})
