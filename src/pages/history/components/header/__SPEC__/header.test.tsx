// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import HistoryHeader from '..'
import { SaveHistoryButton } from '../actions'

const state = vi.hoisted(() => ({
  resumeId: 'abc',
  saveDialogOpen: false,
  setSaveDialogOpen: vi.fn(),
  currentResume: { resumeId: 'abc' },
  versionSummaryReady: true,
  versionTotal: 0,
  latestVersion: null as { id: number } | null,
}))

vi.mock('../../../store', () => ({
  default: (read: (s: typeof state) => unknown) => read(state),
}))

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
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

it('首版入口跟随当前版本，有存档后由页头接手', async () => {
  const user = userEvent.setup()
  const header = <HistoryHeader activeResumeId='abc' hasOptions />
  const { rerender } = render(header)

  expect(screen.queryByRole('button', { name: /保存.*版本/ })).toBeNull()

  rerender(
    <>
      {header}
      <SaveHistoryButton activeResumeId='abc' />
    </>,
  )

  await user.click(screen.getByRole('button', { name: '保存首个版本' }))
  expect(state.setSaveDialogOpen).toHaveBeenCalledWith(true)
  state.saveDialogOpen = true
  state.versionTotal = 1
  state.latestVersion = { id: 1 }
  rerender(<HistoryHeader activeResumeId='abc' hasOptions />)
  expect(screen.getByRole('dialog')).toBeTruthy()
  expect(screen.getByRole('button', { name: '保存当前版本' })).toBeTruthy()
})
