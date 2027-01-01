// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { it, expect, vi } from 'vitest'
import DeleteResumeDialog from '..'

const { read } = vi.hoisted(() => ({ read: vi.fn() }))

vi.mock('@/modules/resume/adapters/supabase/deletion', () => ({
  readResumeDeletionImpact: read,
}))

vi.mock('@/modules/resume/store/current', () => ({
  default: { getState: vi.fn() },
}))

const row = {
  resume_id: 'first',
  type: 'default' as const,
  created_at: 'created',
  updated_at: 'v1',
}

const second = { ...row, resume_id: 'second', updated_at: 'v2' }

const impact = {
  versions: 2,
  shares: 1,
  comments: 0,
  jobs: 0,
}

const button = () => screen.getByRole('button', { name: '删除' })

it('待核对时禁用删除，切换简历后旧响应无效，重试按新简历编号和关联影响确认', async () => {
  let resolve!: (value: Map<string, typeof impact>) => void

  const first = new Promise<Map<string, typeof impact>>((done) => {
    resolve = done
  })

  read
    .mockReturnValueOnce(first)
    .mockRejectedValueOnce(new Error('暂时离线'))
    .mockResolvedValueOnce(new Map([[second.resume_id, impact]]))

  const confirm = vi.fn()

  const dialog = (resume: typeof row, open = true) => (
    <DeleteResumeDialog
      open={open}
      resumeName={resume.resume_id}
      resume={resume}
      onOpenChange={vi.fn()}
      onConfirm={confirm}
    />
  )

  const { rerender } = render(dialog(row))

  await waitFor(() => expect(read).toHaveBeenCalledWith(['first']))
  expect(button()).toBeDisabled()
  fireEvent.click(button())
  expect(confirm).not.toHaveBeenCalled()
  rerender(dialog(second))
  await screen.findByText(/暂时离线/)

  await act(async () => {
    resolve(new Map([['first', impact]]))
    await first
  })

  fireEvent.click(screen.getByRole('button', { name: '重新核对' }))
  await screen.findByText(/2 个历史版本、1 个分享链接/)
  expect(read).toHaveBeenLastCalledWith(['second'])
  rerender(dialog(second, false))
  read.mockResolvedValueOnce(new Map([['second', { ...impact, shares: 3 }]]))
  rerender(dialog(second))
  expect(button()).toBeDisabled()
  await screen.findByText(/2 个历史版本、3 个分享链接/)
  expect(confirm).not.toHaveBeenCalled()
  fireEvent.click(button())

  expect(confirm).toHaveBeenCalledExactlyOnceWith(['second'])
})
