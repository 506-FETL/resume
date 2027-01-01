// @vitest-environment jsdom
import {
  act,
  cleanup,
  renderHook,
  render,
  screen,
  fireEvent,
  waitFor,
} from '@testing-library/react'
import { StrictMode } from 'react'
import { SubmissionForm } from '..'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import user, { type SupabaseUser } from '@/modules/identity/store'
import type {
  JobSubmission,
  SubmissionTarget,
} from '@/modules/tracker/contracts/submissions'
import { correctJobSubmissionMaterial } from '@/modules/tracker/adapters/material-service'
import store from '@/modules/tracker/store'
import { date, job } from '@/modules/tracker/store/__SPEC__/jobs'
import { useSubmissionForm } from '../use-submission-form'

vi.mock('@/modules/tracker/adapters/material-service', () => ({
  correctJobSubmissionMaterial: vi.fn(),
}))

const record: JobSubmission = {
  id: 'initial',
  job_id: 'a',
  user_id: 'account',
  created_at: date,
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

const target = { jobId: 'a', requestId: 'initial' }

const recordSubmission =
  vi.fn<ReturnType<typeof store.getState>['recordSubmission']>()

function open(props: SubmissionTarget) {
  return renderHook(() => useSubmissionForm(props))
}

it('投递弹窗只在用户关闭后结束请求，焦点回到打开按钮', async () => {
  const onClose = vi.fn()
  const { getByRole } = render(<button>记录</button>)
  const opener = getByRole('button')

  opener.focus()

  render(
    <StrictMode>
      <SubmissionForm {...target} opener={opener} onClose={onClose} />
    </StrictMode>,
  )

  const cancel = await screen.findByRole('button', { name: '取消' })

  expect(onClose).not.toHaveBeenCalled()
  fireEvent.click(cancel)
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
  expect(opener).toHaveFocus()
})

beforeEach(() => {
  vi.resetAllMocks()
  user.getState().setCurrentUser({ id: 'account' } as SupabaseUser)

  const jobs = [job('a'), job('b')]

  store.setState({
    findJob: (id) => jobs.find((item) => item.id === id),
    recordSubmission,
    refreshSubmissionJob: vi.fn(async () => {}),
  })
})

afterEach(() => {
  cleanup()
  user.getState().setCurrentUser(null)
  store.setState(store.getInitialState(), true)
})

it('失败后保留表单并允许修改，已保存时刷新失败不重交，重开不持有文件', async () => {
  recordSubmission
    .mockRejectedValueOnce(Error('网络异常'))
    .mockResolvedValueOnce(record)

  const refresh = vi.fn().mockRejectedValueOnce(Error('读取失败'))

  store.setState({ refreshSubmissionJob: refresh })

  const { result, unmount } = open(target)

  act(() => result.current.setChannel('内推'))
  await act(() => result.current.save())
  expect(result.current.error).toBe('网络异常')
  expect(result.current.channel).toBe('内推')
  expect(result.current.busy).toBe(false)
  act(() => result.current.setChannel('官网'))
  await act(() => result.current.save())

  expect(recordSubmission.mock.calls[1][0]).toMatchObject({
    id: 'initial',
    channel: '官网',
  })

  expect(result.current.open).toBe(false)
  expect(refresh).toHaveBeenCalledOnce()
  expect(recordSubmission).toHaveBeenCalledTimes(2)
  unmount()
  expect(open(target).result.current.channel).toBe('')
})

it('更正投递前必须选定原件，失败后可以改用其他文件', async () => {
  const { result } = open({ ...target, correctingRecord: record })

  act(() => result.current.setKind('file'))
  await act(() => result.current.save())
  expect(result.current.error).toContain('请选择')
  expect(correctJobSubmissionMaterial).not.toHaveBeenCalled()

  vi.mocked(correctJobSubmissionMaterial)
    .mockRejectedValueOnce(Error('保存失败'))
    .mockResolvedValueOnce(record)

  const first = new File(['1'], 'first.pdf')
  const next = new File(['2'], 'next.pdf')

  act(() => result.current.setFile(first))
  await act(() => result.current.save())
  expect(result.current.error).toBe('保存失败')
  expect(result.current.file).toBe(first)
  act(() => result.current.setFile(next))
  await act(() => result.current.save())

  expect(vi.mocked(correctJobSubmissionMaterial).mock.calls[1][1].file).toBe(
    next,
  )

  expect(result.current.open).toBe(false)
})

it('选择历史版本直接提交选中编号，不预读当前稿', async () => {
  const { result } = open(target)

  recordSubmission.mockResolvedValueOnce(record)

  act(() => {
    result.current.setKind('platform')
    result.current.pickResume({ value: 'cv', label: '简历' })
    result.current.pickVersion({ value: '2', label: '历史版本' })
  })

  await act(() => result.current.save())

  expect(recordSubmission.mock.calls[0][0]).toMatchObject({
    materialKind: 'platform',
    resumeId: 'cv',
    versionId: 2,
  })
})
