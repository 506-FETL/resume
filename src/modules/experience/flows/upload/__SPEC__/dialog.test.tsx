// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { ExperienceSourceError } from '@/modules/experience/contracts/types'
import { ExperienceUploadDialog } from '../dialog'

const { account, persist } = vi.hoisted(() => ({
  account: { generation: 1, invalidate: vi.fn() },
  persist: vi.fn(),
}))

vi.mock('@/modules/experience/flows/sources', () => ({
  useExperienceSourcesStore: Object.assign(
    (select: (state: typeof account) => unknown) => select(account),
    { getState: () => account },
  ),
}))

vi.mock('../persist', () => ({ persistExperienceUpload: persist }))

test('关闭后重开同一档案保留待确认操作，切换目标不沿用原档案的草稿', async () => {
  const change = vi.fn()

  const dialog = (open: boolean, sourceId: string) => (
    <ExperienceUploadDialog
      open={open}
      initialTab='paste'
      onOpenChange={change}
      sourceId={sourceId}
      sourceRevision='初始修订'
    />
  )

  const { rerender } = render(dialog(true, 'archive'))

  fireEvent.change(await screen.findByLabelText('资料内容'), {
    target: { value: '项目经历' },
  })

  persist.mockRejectedValueOnce(
    new ExperienceSourceError('等待核对', 'no_receipt', 'unknown'),
  )

  fireEvent.click(screen.getByRole('button', { name: '保存' }))
  await screen.findByRole('button', { name: '核对并重试保存' })
  fireEvent.click(screen.getByRole('button', { name: '取消' }))
  expect(change).toHaveBeenCalledWith(false)

  rerender(dialog(false, 'archive'))
  rerender(dialog(true, 'archive'))

  expect(await screen.findByLabelText('资料内容')).toHaveValue('项目经历')
  expect(screen.getByLabelText('资料内容')).toBeDisabled()
  expect(persist).toHaveBeenCalledOnce()
  persist.mockRejectedValueOnce(new Error('确认未写入'))
  fireEvent.click(await screen.findByRole('button', { name: '核对并重试保存' }))
  await screen.findByText('确认未写入')

  expect(persist.mock.calls[1][0]).toMatchObject({
    sourceId: 'archive',
    operationId: persist.mock.calls[0][0].operationId,
    mode: 'verify',
    target: 'replace',
    expectedRevision: '初始修订',
  })

  rerender(dialog(true, 'other'))
  await waitFor(() => expect(screen.getByLabelText('资料内容')).toHaveValue(''))
  expect(screen.queryByText('确认未写入')).not.toBeInTheDocument()
})
