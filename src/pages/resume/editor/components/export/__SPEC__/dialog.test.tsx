// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { toast } from 'sonner'
import { useResumeCheckStore as checks } from '../../../store/checks'
import ExportDialog from '..'

const api = vi.hoisted(() => ({
  isInitialized: true,
  currentResumeId: 'r',
  currentUser: { id: 'owner' },
  basics: { name: '测试' },
  documentState: { status: 'ready', error: null },
  sourceRef: { current: {} },
  handlePrint: vi.fn(),
  isSourceCurrent: vi.fn(),
  getPersistedSnapshot: vi.fn(),
  check: vi.fn(),
  exportToPdf: vi.fn(),
  exportToDoc: vi.fn(),
}))

vi.mock('@/modules/resume/store/form', () => ({
  default: Object.assign((select: (s: typeof api) => unknown) => select(api), {
    getState: () => api,
  }),
}))

vi.mock('@/modules/resume/store/export', () => ({
  default: Object.assign((select: (s: typeof api) => unknown) => select(api), {
    getState: () => api,
  }),
}))

vi.mock('@/modules/identity/store', () => ({
  default: Object.assign((select: (s: typeof api) => unknown) => select(api), {
    getState: () => api,
  }),
}))

vi.mock('../../../hooks/document/use-editor-snapshot', () => ({
  useEditorSnapshot: () => ({ name: '原稿' }),
}))

vi.mock('@/modules/optimization/application/content-check', () => ({
  checkResume: api.check,
}))

vi.mock('sonner', () => ({ toast: { warning: vi.fn() } }))

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: () => true,
}))

function Location() {
  return <output data-testid='query'>{useLocation().search}</output>
}

function open() {
  render(
    <MemoryRouter initialEntries={['/resume/editor?check=1&jobId=j']}>
      <ExportDialog trigger={<button>导出</button>} />
      <Location />
    </MemoryRouter>,
  )
}

const button = (name: string) => screen.getByRole('button', { name })

beforeEach(() => {
  vi.resetAllMocks()
  api.getPersistedSnapshot.mockReturnValue({ name: '最新稿' })
  api.currentUser.id = 'owner'
  api.documentState.status = 'ready'
  api.isSourceCurrent.mockReturnValue(true)
  api.check.mockReturnValue({ issues: [] })

  checks.setState({
    ...checks.getInitialState(),
    identity: 'owner:r',
    snapshotSignature: JSON.stringify({ name: '原稿' }),
    sourceStatus: 'ready',
    ruleStatus: 'ready',
  })
})

test('从工作台进入只消费检查参数，提交时重新检查最新快照，检查报错仍可导出 PDF', async () => {
  open()

  await waitFor(() => expect(button('导出 PDF')).toBeEnabled(), {
    timeout: 3000,
  })

  expect(screen.getByTestId('query').textContent).toBe('?jobId=j')
  expect(api.check).not.toHaveBeenCalled()

  api.check.mockImplementationOnce(() => {
    throw Error()
  })

  fireEvent.click(button('导出 PDF'))
  await waitFor(() => expect(api.exportToPdf).toHaveBeenCalledOnce())
  expect(api.check).toHaveBeenCalledWith({ name: '最新稿' }, expect.anything())

  expect(toast.warning).toHaveBeenCalledWith(
    expect.stringContaining('仍会继续导出'),
  )

  expect(api.exportToDoc).not.toHaveBeenCalled()
})

test('切换 Word 时只导出当前账户的文档，重开恢复 PDF', async () => {
  const user = userEvent.setup()

  open()
  await waitFor(() => expect(button('导出 PDF')).toBeEnabled())
  await user.click(screen.getByRole('tab', { name: 'Word' }))
  api.currentUser.id = 'other'
  fireEvent.click(button('导出 Word'))
  expect(api.exportToDoc).not.toHaveBeenCalled()
  api.currentUser.id = 'owner'
  fireEvent.click(button('导出 Word'))
  expect(api.exportToDoc).toHaveBeenCalledOnce()
  fireEvent.click(await screen.findByRole('button', { name: '导出' }))
  await waitFor(() => expect(button('导出 PDF')).toBeEnabled())
  fireEvent.click(button('返回编辑'))
  await waitFor(() => expect(button('导出')).toHaveFocus())
})

test('分页未准备好时保留格式选择，禁止提交', async () => {
  api.documentState.status = 'measuring'
  open()
  await screen.findByText('PDF 分页准备中…')
  expect(button('导出 PDF')).toBeDisabled()
  expect(api.exportToPdf).not.toHaveBeenCalled()
})

test('退出弹窗后定位本轮未核实的第一处示例', async () => {
  checks.setState({ snapshotSignature: 'older' })

  api.check.mockReturnValue({
    issues: [
      {
        id: 'sample',
        kind: 'example',
        severity: 'warning',
        source: 'rule',
        title: '请核实示例',
        resolved: false,
        targets: [],
      },
    ],
  })

  open()
  fireEvent.click(await screen.findByRole('button', { name: '逐项查看' }))

  await waitFor(() =>
    expect(checks.getState()).toMatchObject({
      tab: 'checks',
      filter: 'warning',
      selectedIssueId: 'sample',
      requestVersion: 1,
    }),
  )
})
