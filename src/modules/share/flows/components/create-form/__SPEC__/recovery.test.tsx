// @vitest-environment jsdom
import QueryProvider from '@/lib/data/query-provider'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { IncompleteShareCreation } from '@/modules/share/contracts/publication'
import { version } from '@/modules/share/flows/__SPEC__/fixtures'
import { CreateForm } from '..'

vi.mock('@/modules/resume/adapters/supabase/catalog/share', () => ({
  listShareVersionOptions: async () => [version],
}))

vi.mock('@/modules/identity/store', () => ({
  default: Object.assign(
    (select: (s: object) => unknown) =>
      select({ currentUser: { id: 'owner' }, accountRevision: 1 }),
    {
      subscribe: vi.fn(),
      getState: () => ({ currentUser: { id: 'owner' }, accountRevision: 1 }),
    },
  ),
}))

it('投递超时保留表单，直接重试且不声称已经生成版本', async () => {
  const submit = vi
    .fn()
    .mockRejectedValueOnce(new IncompleteShareCreation())
    .mockResolvedValueOnce(true)

  const { container } = render(
    <CreateForm
      formId='share-form'
      submitting={false}
      onSubmittingChange={vi.fn()}
      resumeId='resume'
      onCreate={submit}
    />,
    { wrapper: QueryProvider },
  )

  fireEvent.click(screen.getByRole('radio', { name: '正式投递' }))

  fireEvent.change(screen.getByLabelText('链接名称'), {
    target: { value: '投递链接' },
  })

  fireEvent.submit(container.querySelector('form')!)

  expect(await screen.findByRole('alert')).toHaveTextContent('尚未确认创建结果')

  expect(screen.getByLabelText('链接名称')).toHaveValue('投递链接')

  expect(submit).toHaveBeenCalledOnce()

  fireEvent.submit(container.querySelector('form')!)
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())

  expect(submit).toHaveBeenLastCalledWith(
    { kind: 'current' },
    expect.objectContaining({ purpose: 'application', label: '投递链接' }),
  )
})
