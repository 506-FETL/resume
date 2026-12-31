// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { ExperienceSourceError } from '@/modules/experience/contracts/types'
import { ExperienceUploadDialog } from '../dialog'

const { account, persist } = vi.hoisted(() => ({
  account: { invalidate: vi.fn() },
  persist: vi.fn(),
}))

vi.mock('@/modules/experience/store', () => ({
  invalidateExperience: account.invalidate,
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
      currentVersionId='初始修订'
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
  await screen.findByRole('button', { name: '重试保存' })
  fireEvent.click(screen.getByRole('button', { name: '取消' }))
  expect(change).toHaveBeenCalledWith(false)

  rerender(dialog(false, 'archive'))
  rerender(dialog(true, 'archive'))

  expect(await screen.findByLabelText('资料内容')).toHaveValue('项目经历')
  expect(screen.getByLabelText('资料内容')).toBeEnabled()
  expect(persist).toHaveBeenCalledOnce()
  persist.mockRejectedValueOnce(new Error('确认未写入'))
  fireEvent.click(await screen.findByRole('button', { name: '重试保存' }))
  await screen.findByText('确认未写入')

  expect(persist.mock.calls[1][0]).toMatchObject({
    sourceId: 'archive',
    target: 'replace',
    expectedVersionId: '初始修订',
  })

  rerender(dialog(true, 'other'))
  await waitFor(() => expect(screen.getByLabelText('资料内容')).toHaveValue(''))
  expect(screen.queryByText('确认未写入')).not.toBeInTheDocument()
})

test('换版冲突后在原弹窗移除失败项，重选文件按新修订提交', async () => {
  const dialog = (revision: string) => (
    <ExperienceUploadDialog
      open
      onOpenChange={vi.fn()}
      sourceId='archive'
      sourceName='作品集'
      currentVersionId={revision}
    />
  )

  const { rerender } = render(dialog('旧修订'))

  async function upload(name: string) {
    fireEvent.change(await screen.findByLabelText('选择职业档案文件'), {
      target: { files: [new File(['正文'], name)] },
    })

    fireEvent.click(await screen.findByRole('button', { name: '保存' }))
  }

  persist
    .mockClear()
    .mockRejectedValueOnce(
      new ExperienceSourceError('已修改', 'source_version_conflict'),
    )
    .mockResolvedValueOnce({
      source: { id: 'archive', name: '作品集' },
      versionId: 'v3',
    })

  await upload('初稿.txt')

  const confirm = await screen.findByRole('button', {
    name: '确认基于新版保存',
  })

  expect(confirm).toBeDisabled()
  rerender(dialog('新修订'))
  expect(confirm).toBeEnabled()
  fireEvent.click(screen.getByRole('button', { name: '移除初稿.txt' }))
  await upload('新稿.txt')
  await screen.findByText('已保存')

  expect(persist.mock.calls.map(([job]) => job.expectedVersionId)).toEqual([
    '旧修订',
    '新修订',
  ])

  for (const [command] of persist.mock.calls)
    expect(command).not.toHaveProperty('operationId')
})

test('换版冲突后移除粘贴失败项，保留正文，重新保存使用已刷新的版本', async () => {
  const dialog = (revision: string) => (
    <ExperienceUploadDialog
      open
      initialTab='paste'
      onOpenChange={vi.fn()}
      sourceId='archive'
      sourceName='作品集'
      currentVersionId={revision}
    />
  )

  const { rerender } = render(dialog('旧修订'))

  persist
    .mockClear()
    .mockRejectedValueOnce(
      new ExperienceSourceError('已修改', 'source_version_conflict'),
    )
    .mockResolvedValueOnce({
      source: { id: 'archive', name: '作品集' },
      versionId: 'v3',
    })

  fireEvent.change(await screen.findByLabelText('资料内容'), {
    target: { value: '保留正文' },
  })

  fireEvent.click(screen.getByRole('button', { name: '保存' }))
  await screen.findByRole('button', { name: '确认基于新版保存' })
  rerender(dialog('新修订'))
  fireEvent.click(screen.getByRole('button', { name: '移除作品集' }))
  fireEvent.click(screen.getByRole('button', { name: '保存' }))
  await screen.findByText('已保存')

  expect(persist.mock.calls[1][0]).toMatchObject({
    text: '保留正文',
    expectedVersionId: '新修订',
  })
})
