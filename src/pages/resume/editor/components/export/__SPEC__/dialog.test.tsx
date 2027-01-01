// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { useResumeCheckStore as checks } from '../../../store/checks'
import ExportDialog from '..'

const api = vi.hoisted(() => ({
  isInitialized: true,
  currentResumeId: 'r',
  documentSessionId: 1,
  documentChangeRevision: 0,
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
  api.documentState.status = 'ready'
  api.isSourceCurrent.mockReturnValue(true)
  api.check.mockReturnValue({ issues: [] })

  checks.setState({
    ...checks.getInitialState(),
    sessionId: 1,
    resumeId: 'r',
    snapshotRevision: 0,
    sourceStatus: 'ready',
    ruleStatus: 'ready',
  })
})

test('从工作台进入只消费检查参数，导出时复用已有检查，不读取和重算整份快照', async () => {
  open()

  await waitFor(() => expect(button('导出 PDF')).toBeEnabled(), {
    timeout: 3000,
  })

  expect(screen.getByTestId('query').textContent).toBe('?jobId=j')
  expect(api.check).not.toHaveBeenCalled()

  fireEvent.click(button('导出 PDF'))
  await waitFor(() => expect(api.exportToPdf).toHaveBeenCalledOnce())
  expect(api.check).not.toHaveBeenCalled()
  expect(api.getPersistedSnapshot).not.toHaveBeenCalled()
  expect(api.exportToDoc).not.toHaveBeenCalled()
})

test('切换 Word 时只导出当前编辑会话的文档，重开恢复 PDF', async () => {
  const user = userEvent.setup()

  open()
  await waitFor(() => expect(button('导出 PDF')).toBeEnabled())
  await user.click(screen.getByRole('tab', { name: 'Word' }))
  api.documentSessionId = 2
  fireEvent.click(button('导出 Word'))
  expect(api.exportToDoc).not.toHaveBeenCalled()
  api.documentSessionId = 1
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
  checks.setState({ snapshotRevision: -1 })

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

test('检查失败时不阻止导出，也不执行第二次检查', async () => {
  checks.setState({ ruleStatus: 'error' })
  open()
  await waitFor(() => expect(button('导出 PDF')).toBeEnabled())
  fireEvent.click(button('导出 PDF'))
  await waitFor(() => expect(api.exportToPdf).toHaveBeenCalledOnce())
  expect(api.check).not.toHaveBeenCalled()
})
