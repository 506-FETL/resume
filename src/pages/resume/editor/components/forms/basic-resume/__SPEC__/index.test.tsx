// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import BasicResumeForm from '..'

vi.mock('@/modules/resume/store/form', async () => {
  const { DEFAULT_BASICS } =
    await import('@/modules/resume/contracts/schema/form/identity/basic')

  return { default: { getState: () => ({ basics: DEFAULT_BASICS }) } }
})

vi.mock('../../shared/resume-form-sync', () => ({ ResumeFormSync: () => null }))

test('常用联系方式在最前，没选照片时只显示添加，折叠其他个人资料后保留输入', async () => {
  const user = userEvent.setup()
  const { container } = render(<BasicResumeForm />)

  expect(
    Array.from(container.querySelectorAll('[data-form-field]'), (node) =>
      node.getAttribute('data-form-field'),
    ),
  ).toEqual(['name', 'phone', 'email'])

  expect(screen.getByRole('button', { name: '添加照片' })).toBeEnabled()
  expect(screen.queryByRole('button', { name: '移除' })).toBeNull()

  const toggle = screen.getByRole('button', { name: '更多个人信息' })

  await user.click(toggle)
  await user.type(screen.getByRole('textbox', { name: '籍贯' }), '杭州')
  await user.click(toggle)

  await waitFor(() =>
    expect(screen.queryByRole('textbox', { name: '籍贯' })).toBeNull(),
  )

  await user.click(toggle)
  expect(screen.getByRole('textbox', { name: '籍贯' })).toHaveValue('杭州')
})
