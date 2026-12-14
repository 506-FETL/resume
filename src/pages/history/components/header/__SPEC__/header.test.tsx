// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import HistoryHeader from '..'

const state = vi.hoisted(() => ({
  currentResume: { resumeId: 'abc' },
  versionSummaryReady: true,
  versionTotal: 0,
}))

vi.mock('../../../store', () => ({
  default: (read: (s: typeof state) => unknown) => read(state),
}))

vi.mock('@/hooks/use-reduced-motion', () => ({
  useReducedMotion: () => true,
}))

vi.mock('../resume-selector', () => ({
  default: () => <button>选择简历</button>,
}))

vi.mock('../../save-version-dialog', () => ({
  default: ({ open }: { open: boolean }) =>
    open && <div role='dialog'>保存版本</div>,
}))

it('无云端简历时只保留标题，未选择时可以选择简历', () => {
  const { rerender } = render(
    <HistoryHeader activeResumeId={null} hasOptions={false} />,
  )

  expect(screen.getByText('历史版本')).toBeTruthy()
  expect(screen.queryByRole('button')).toBeNull()
  rerender(<HistoryHeader activeResumeId={null} hasOptions />)
  expect(screen.getByRole('button', { name: '选择简历' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: /保存.*版本/ })).toBeNull()
})

it('明确提供保存首个版本的操作', async () => {
  const user = userEvent.setup()

  render(<HistoryHeader activeResumeId='abc' hasOptions />)
  await user.click(screen.getByRole('button', { name: '保存首个版本' }))
  expect(screen.getByRole('dialog')).toBeTruthy()
})
