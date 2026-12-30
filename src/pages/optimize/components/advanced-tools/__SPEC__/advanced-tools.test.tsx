// @vitest-environment jsdom
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { notifyResumeReadChanged } from '@/modules/resume/application/read-events'
import {
  act,
  cleanup,
  render,
  screen,
  fireEvent,
  waitFor,
} from '@testing-library/react'
import { beforeEach, afterEach, expect, vi, it } from 'vitest'
import { useJobContextStore } from '@/modules/tracker/store/job-context'
import store from '../../../store'
import { report, resume } from '../../../__SPEC__/fixture'
import AdvancedTools from '..'

const api = vi.hoisted(() => ({
  load: vi.fn(),
  read: vi.fn(),
  latest: vi.fn(),
  success: vi.fn(),
  preload: vi.fn(),
}))

vi.mock('@/modules/identity/store', async () => ({
  default: (await import('zustand')).create(() => ({
    currentUser: { id: 'reader' },
  })),
}))

vi.mock('@/modules/optimization/adapters/reports-service', () => ({
  readLatestAtsSelection: api.latest,
}))

vi.mock('@/modules/tracker/flows/job-context', () => ({
  readJobContextDescription: api.read,
}))

vi.mock('@/hooks/viewport/use-mobile', () => ({ useIsMobile: () => false }))

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: () => true,
}))

vi.mock('sonner', () => ({ toast: { success: api.success } }))

vi.mock('../../../utils/resume-data', () => ({
  fetchResumeDataForAnalysis: api.load,
}))

vi.mock('../tool-modules', () => ({
  AtsPreviewTool: Object.assign(() => <p>预览内容</p>, {
    preload: api.preload,
  }),
  FormatterTool: Object.assign(() => <p>建议内容</p>, { preload: api.preload }),
  JobDescriptionTool: Object.assign(() => <p>岗位工具</p>, {
    preload: api.preload,
  }),
  ToolSkeleton: () => <p>准备工具</p>,
}))

const button = (name: string | RegExp) => screen.getByRole('button', { name })

beforeEach(() => {
  api.latest.mockResolvedValue({ resume: null, report: null })
  api.read.mockResolvedValue('招聘描述')
  api.load.mockResolvedValue(resume)
  api.preload.mockResolvedValue(undefined)

  store.setState({
    selectedResumeId: 'resume',
    selectedResumeType: 'online',
  })
})

afterEach(() => {
  cleanup()
  client.clear()
  store.setState(store.getInitialState())
  useJobContextStore.setState({ context: null })
  window.history.replaceState({}, '', '/')
  vi.resetAllMocks()
})

it('没有目标暂不展示工具，打开后与岗位描述并行准备简历，切换目标关闭弹窗', async () => {
  store.setState({ selectedResumeId: null })
  render(<AdvancedTools />)
  expect(screen.queryByLabelText('简历工具')).toBeNull()
  window.history.replaceState({}, '', '/?jobId=job')

  const job = {
    id: 'job',
    userId: 'reader',
    company: '甲',
    position: '研发',
    resumeId: 'resume',
    resumeType: null,
    resumeName: null,
  }

  useJobContextStore.setState({ context: job })
  act(() => store.setState({ selectedResumeId: 'resume' }))
  fireEvent.click(button('按岗位改写'))
  expect(await screen.findByText('岗位工具')).toBeInTheDocument()
  await waitFor(() => expect(api.read).toHaveBeenCalledWith(job))
  expect(api.load).toHaveBeenCalledWith('resume', false)
  act(() => store.setState({ selectedResumeId: 'other' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(store.getState().advancedToolOpen).toBe(false)
})

it('报告加载失败后重试同时读取正文，恢复展示建议', async () => {
  api.latest.mockRejectedValueOnce(new Error('读取失败'))
  api.latest.mockResolvedValueOnce({ report: report(), resume: null })
  render(<AdvancedTools />)

  fireEvent.click(
    await screen.findByRole('button', { name: /修改建议，检测报告读取失败/ }),
  )

  expect(await screen.findByText('暂时无法读取检测报告')).toBeInTheDocument()
  expect(api.load).not.toHaveBeenCalled()
  fireEvent.click(button('重新加载'))
  expect(await screen.findByText('建议内容')).toBeInTheDocument()
  expect(api.latest).toHaveBeenCalledWith('resume')
  expect(api.load).toHaveBeenCalledOnce()
})

it('刷新失败时预览仍保留，重试成功后关闭错误提示', async () => {
  api.load
    .mockResolvedValueOnce(resume)
    .mockRejectedValueOnce(new Error('网络超时'))

  render(<AdvancedTools />)
  fireEvent.click(button('ATS 预览'))
  expect(await screen.findByText('预览内容')).toBeInTheDocument()
  fireEvent.click(button('刷新简历'))

  expect(await screen.findByRole('alert')).toHaveTextContent(
    '刷新失败，已保留上次读取的内容',
  )

  expect(screen.getByText('预览内容')).toBeInTheDocument()
  fireEvent.click(button('重试'))
  await waitFor(() => expect(api.success).toHaveBeenCalledWith('已刷新简历'))
  expect(screen.queryByRole('alert')).toBeNull()
})

it('同一份简历保存后更新版本，不卸载正在处理保存结果的建议面板', async () => {
  store.getState().acceptReport(report())
  render(<AdvancedTools />)
  fireEvent.click(button(/修改建议/))

  const panel = await screen.findByText('建议内容')

  api.load.mockImplementationOnce(() => new Promise(() => {}))

  act(() =>
    notifyResumeReadChanged('resume', {
      owner: 'reader',
      label: { resume_id: 'resume', display_name: '简历', updated_at: 'v2' },
    }),
  )

  expect(screen.queryByText('建议内容')).toBe(panel)
})
