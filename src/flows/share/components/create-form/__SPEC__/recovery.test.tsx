// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { IncompleteShareCreation } from '@/modules/share/contracts/publication'
import { fixed } from '../../../__SPEC__/fixtures'
import { CreateForm } from '..'

vi.mock('@/store/user', () => ({
  default: Object.assign(
    (select: (s: object) => unknown) =>
      select({ currentUser: { id: 'owner' }, accountRevision: 1 }),
    { subscribe: vi.fn() },
  ),
}))

it('保存历史后遇到超时，保留表单并选择已冻结版本，只在再次提交时核实', async () => {
  const submit = vi
    .fn()
    .mockRejectedValueOnce(new IncompleteShareCreation('insert-unknown', fixed))
    .mockResolvedValueOnce(true)

  const { container } = render(
    <CreateForm
      formId='share-form'
      submitting={false}
      onSubmittingChange={vi.fn()}
      resumeId='resume'
      onCreate={submit}
    />,
  )

  fireEvent.click(screen.getByRole('radio', { name: '正式投递' }))

  fireEvent.change(screen.getByLabelText('链接名称'), {
    target: { value: '投递链接' },
  })

  fireEvent.submit(container.querySelector('form')!)

  expect(await screen.findByRole('alert')).toHaveTextContent(
    '已保存历史版本 V4',
  )

  expect(screen.getByLabelText('链接名称')).toHaveValue('投递链接')

  expect(screen.getByRole('combobox')).toHaveAccessibleName(
    '分享版本：固定版本 · V4 · 投递版',
  )

  expect(submit).toHaveBeenCalledOnce()

  fireEvent.submit(container.querySelector('form')!)
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())

  expect(submit).toHaveBeenLastCalledWith(
    { kind: 'history', versionId: 12 },
    expect.objectContaining({ purpose: 'application', label: '投递链接' }),
  )
})

it('已冻结版本不可用时，用户可以明确改回最新云端内容', async () => {
  const submit = vi
    .fn()
    .mockRejectedValueOnce(new IncompleteShareCreation('frozen', fixed))
    .mockResolvedValue(true)

  const { container } = render(
    <CreateForm
      formId='new-form'
      submitting={false}
      onSubmittingChange={vi.fn()}
      resumeId='resume'
      onCreate={submit}
    />,
  )

  fireEvent.click(screen.getByRole('radio', { name: '正式投递' }))
  fireEvent.submit(container.querySelector('form')!)

  fireEvent.click(
    await screen.findByRole('button', { name: '改用最新云端内容' }),
  )

  expect(submit).toHaveBeenCalledOnce()
  fireEvent.submit(container.querySelector('form')!)

  await waitFor(() =>
    expect(submit).toHaveBeenLastCalledWith(
      { kind: 'current' },
      expect.objectContaining({ restartFromCurrent: true }),
    ),
  )
})
