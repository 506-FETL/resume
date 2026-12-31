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
      select({ currentUser: { id: 'owner' } }),
    {
      subscribe: vi.fn(),
      getState: () => ({ currentUser: { id: 'owner' } }),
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

  const firstId = submit.mock.calls[0][1].operationId

  expect(firstId).toEqual(expect.any(String))
  expect(submit.mock.calls[1][1].operationId).toBe(firstId)

  expect(submit).toHaveBeenLastCalledWith(
    { kind: 'current' },
    expect.objectContaining({ purpose: 'application', label: '投递链接' }),
  )
})

it('回执丢失后改名称、改密码、关闭后重开都不复用旧链接', async () => {
  const submit = vi.fn().mockRejectedValue(new IncompleteShareCreation())

  const form = (open: boolean) => (
    <CreateForm
      formId='share-form'
      open={open}
      submitting={false}
      onSubmittingChange={vi.fn()}
      resumeId='resume'
      onCreate={submit}
    />
  )

  const { container, rerender } = render(form(true), { wrapper: QueryProvider })

  async function publish() {
    fireEvent.submit(container.querySelector('form')!)
    await screen.findByRole('alert')
  }

  fireEvent.click(screen.getByRole('switch', { name: '需要访问密码' }))

  fireEvent.change(screen.getByLabelText('访问密码'), {
    target: { value: 'first' },
  })

  await publish()

  fireEvent.change(screen.getByLabelText('链接名称'), {
    target: { value: '另一链接' },
  })

  await publish()

  fireEvent.change(screen.getByLabelText('访问密码'), {
    target: { value: 'second' },
  })

  await publish()
  rerender(form(false))
  rerender(form(true))
  await publish()

  expect(
    new Set(submit.mock.calls.map(([, options]) => options.operationId)).size,
  ).toBe(4)
})
