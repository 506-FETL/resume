// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import QueryProvider from '@/lib/data/query-provider'
import { workspaceQueryClient } from '@/lib/data/query-client'
import user, { type SupabaseUser } from '@/modules/identity/store'
import { SubmissionSaveError } from '@/modules/tracker/contracts/errors'
import type {
  JobSubmission,
  SubmissionTarget,
} from '@/modules/tracker/contracts/submissions'
import {
  correctJobSubmissionMaterial,
  getJobSubmissionState,
  listJobSubmissions,
} from '@/modules/tracker/adapters/material-service'
import store from '@/modules/tracker/store'
import { submissionsQuery } from '@/modules/tracker/store/submissions'
import { date, job } from '@/modules/tracker/store/__SPEC__/jobs'
import SubmissionList from '../../submission-list'
import { SubmissionForm } from '..'
import { useSubmissionForm } from '../use-submission-form'

vi.mock('@/modules/tracker/adapters/material-service', () => ({
  correctJobSubmissionMaterial: vi.fn(),
  getJobSubmissionState: vi.fn(),
  listJobSubmissions: vi.fn(),
}))

const record: JobSubmission = {
  id: 'initial',
  job_id: 'a',
  user_id: 'account',
  created_at: date,
  is_primary: true,
  submitted_on: null,
  channel: null,
  note: null,
  supplemented_at: null,
  jd_updated_at: null,
  material_kind: 'file',
  resume_id: null,
  version_id: null,
  file_name: 'old.pdf',
  file_mime: 'application/pdf',
  file_size: 10,
}

const target = { jobId: 'a', requestId: 'initial', expectedWorkflowRevision: 1 }

const recordSubmission =
  vi.fn<ReturnType<typeof store.getState>['recordSubmission']>()

function open(props: SubmissionTarget) {
  return renderHook(() => useSubmissionForm({ ...props, onClose: vi.fn() }))
}

beforeEach(() => {
  vi.resetAllMocks()
  user.getState().setCurrentUser({ id: 'account' } as SupabaseUser)

  store.setState({
    jobs: [job('a'), job('b')],
    recordSubmission,
    refreshSubmissionJob: vi.fn(async () => {}),
  })
})

afterEach(() => {
  cleanup()
  user.getState().setCurrentUser(null)
  store.setState(store.getInitialState(), true)
})

it('临时关闭后详情显示待核实，列表读回原操作才清除暂存并刷新进度', async () => {
  vi.mocked(getJobSubmissionState).mockResolvedValueOnce({ kind: 'none' })
  recordSubmission.mockRejectedValueOnce(Error('回执丢失'))
  render(<SubmissionList jobId='a' />, { wrapper: QueryProvider })
  await screen.findByText(/尚未记录投递/)

  const first = open(target)

  act(() => first.result.current.setChannel('内推'))
  await act(() => first.result.current.save())
  first.unmount()

  await screen.findByText('投递保存结果待核实')
  expect(screen.getByRole('button', { name: '继续核实' })).toBeEnabled()
  expect(screen.queryByText(/尚未记录投递/)).toBeNull()
  expect(screen.queryByRole('button', { name: '记录投递' })).toBeNull()

  const list = submissionsQuery(store.getState().accountScope, 'a')

  const read = async (primary: JobSubmission) => {
    vi.mocked(getJobSubmissionState).mockResolvedValueOnce({
      kind: 'ready',
      primary,
      legacy: [],
    })

    await act(() => workspaceQueryClient.refetchQueries(list))
  }

  await read({ ...record, id: 'different' })
  expect(store.getState().refreshSubmissionJob).not.toHaveBeenCalled()
  expect(open(target).result.current.channel).toBe('内推')

  await read({ ...record, channel: '内推' })
  await screen.findByText('内推')
  expect(screen.queryByText('继续核实')).toBeNull()
  expect(open(target).result.current.uncertain).toBe(false)

  expect(store.getState().refreshSubmissionJob).toHaveBeenCalledExactlyOnceWith(
    'a',
  )

  expect(recordSubmission).toHaveBeenCalledOnce()
})

it('更正回执丢失时原件区隐藏旧预览，继续核实仍用同一文件和旧修订', async () => {
  vi.mocked(getJobSubmissionState).mockResolvedValue({
    kind: 'ready',
    primary: record,
    legacy: [],
  })

  vi.mocked(correctJobSubmissionMaterial)
    .mockRejectedValueOnce(Error('回执丢失'))
    .mockResolvedValueOnce({
      ...record,
      file_name: 'new.pdf',
      supplemented_at: date,
    })

  render(<SubmissionList jobId='a' compact />, {
    wrapper: QueryProvider,
  })

  await screen.findByText('old.pdf')

  const file = new File(['pdf'], 'new.pdf')
  const form = open({ jobId: 'a', requestId: 'edit', correctingRecord: record })

  act(() => {
    form.result.current.setKind('file')
    form.result.current.setFile(file)
  })

  await act(() => form.result.current.save())
  form.unmount()
  await screen.findByText('原件更正结果待核实')
  expect(screen.queryByText('old.pdf')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '继续核实' }))
  fireEvent.click(await screen.findByRole('button', { name: '重试更正' }))
  await screen.findByText('new.pdf', { selector: 'span' })
  expect(screen.queryByText('继续核实')).toBeNull()

  const calls = vi.mocked(correctJobSubmissionMaterial).mock.calls

  expect(calls[1][1]).toBe(calls[0][1])
  expect(calls[1][1]).toMatchObject({ file, expectedSupplementedAt: null })
})

it.each(['Esc', '暂时关闭'])(
  '投递遇到 503 后使用 %s 退出，重开查询原记录后不再提交',
  async (exit) => {
    recordSubmission.mockRejectedValueOnce(
      new SubmissionSaveError('服务暂时不可用', 'unknown'),
    )

    vi.mocked(listJobSubmissions).mockResolvedValueOnce([record])

    const onClose = vi.fn()
    const first = render(<SubmissionForm {...target} onClose={onClose} />)

    fireEvent.change(screen.getByLabelText(/投递渠道/), {
      target: { value: '内推' },
    })

    fireEvent.click(screen.getByText('确认已投递'))
    await screen.findByText('查询保存结果')

    if (exit === 'Esc') fireEvent.keyDown(document, { key: 'Escape' })
    else fireEvent.click(screen.getByText('暂时关闭'))

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
    first.unmount()
    render(<SubmissionForm {...target} requestId='reopen' onClose={onClose} />)
    expect(screen.getByLabelText(/投递渠道/)).toHaveValue('内推')
    expect(screen.getByLabelText(/投递渠道/)).toBeDisabled()
    fireEvent.click(screen.getByText('查询保存结果'))
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(2))
    expect(recordSubmission).toHaveBeenCalledOnce()
    expect(open(target).result.current.uncertain).toBe(false)
  },
)

it('重开未确认的投递仍显示所选历史版本，重试提交该版本', async () => {
  recordSubmission.mockRejectedValue(Error('断网'))

  const first = open(target)

  act(() => {
    first.result.current.setKind('platform')
    first.result.current.pickResume({ value: 'resume', label: '产品简历' })
    first.result.current.pickVersion({ value: '12', label: '第 3 版 · 内推版' })
  })

  await act(() => first.result.current.save())
  first.unmount()

  render(<SubmissionForm {...target} requestId='again' onClose={vi.fn()} />, {
    wrapper: QueryProvider,
  })

  expect(screen.getByLabelText('已保存版本')).toHaveTextContent(
    '第 3 版 · 内推版',
  )

  fireEvent.click(screen.getByText('重试保存'))
  await waitFor(() => expect(recordSubmission).toHaveBeenCalledTimes(2))

  expect(recordSubmission.mock.calls[1][0]).toMatchObject({
    id: target.requestId,
    versionId: 12,
  })
})

it('原件更正断网后可暂时关闭，重开沿用同一原件、原因和更正前版本', async () => {
  const correction = { jobId: 'a', requestId: 'edit', correctingRecord: record }
  const file = new File(['pdf'], 'new.pdf')

  vi.mocked(correctJobSubmissionMaterial)
    .mockRejectedValueOnce(Error('断网'))
    .mockResolvedValueOnce(record)

  const first = open(correction)

  act(() => {
    first.result.current.setKind('file')
    first.result.current.setFile(file)
    first.result.current.setReason('更新版本')
  })

  await act(() => first.result.current.save())
  act(() => first.result.current.close())
  first.unmount()
  expect(open(target).result.current.uncertain).toBe(false)

  const resumed = open({
    ...correction,
    requestId: 'again',
    correctingRecord: { ...record, supplemented_at: date },
  })

  expect(resumed.result.current).toMatchObject({
    uncertain: true,
    reason: '更新版本',
    kind: 'file',
  })

  expect(resumed.result.current.file).toBe(file)
  await act(() => resumed.result.current.save())

  expect(vi.mocked(correctJobSubmissionMaterial).mock.calls[1][1]).toBe(
    vi.mocked(correctJobSubmissionMaterial).mock.calls[0][1],
  )

  expect(resumed.result.current.open).toBe(false)
  expect(open(correction).result.current.uncertain).toBe(false)
})

it('临时关闭后只在同一岗位重试原操作号，切换账号清除未确认投递', async () => {
  recordSubmission.mockRejectedValue(Error('断网'))

  const first = open(target)

  act(() => first.result.current.setNote('待确认'))
  await act(() => first.result.current.save())
  first.unmount()

  const other = open({ ...target, jobId: 'b' })

  expect(other.result.current.note).toBe('')
  other.unmount()

  const resumed = open({
    ...target,
    requestId: 'new',
    expectedWorkflowRevision: 2,
  })

  expect(resumed.result.current.note).toBe('待确认')
  await act(() => resumed.result.current.save())

  expect(recordSubmission.mock.calls[1][0]).toBe(
    recordSubmission.mock.calls[0][0],
  )

  resumed.unmount()
  user.getState().setCurrentUser({ id: 'another' } as SupabaseUser)
  user.getState().setCurrentUser({ id: 'account' } as SupabaseUser)
  expect(open(target).result.current.uncertain).toBe(false)
})
