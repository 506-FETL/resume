// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import PurposeFields from '..'
import { formatSharedContacts } from '../../../utils'

it.each([
  [true, true, '显示手机号和邮箱'],
  [true, false, '仅显示手机号'],
  [false, true, '仅显示邮箱'],
  [false, false, '隐藏手机号和邮箱'],
] as const)(
  '手机号 %s 和邮箱 %s 的可见范围一致',
  (showPhone, showEmail, expected) => {
    expect(formatSharedContacts({ showPhone, showEmail })).toBe(expected)

    render(
      <PurposeFields
        purpose='review'
        showPhone={showPhone}
        showEmail={showEmail}
        onPurposeChange={vi.fn()}
        onShowPhoneChange={vi.fn()}
        onShowEmailChange={vi.fn()}
      />,
    )

    expect(screen.getByRole('switch', { name: /手机号/ })).toHaveAttribute(
      'aria-checked',
      String(showPhone),
    )

    expect(screen.getByRole('switch', { name: /邮箱/ })).toHaveAttribute(
      'aria-checked',
      String(showEmail),
    )

    expect(screen.getByText(/随编辑更新/)).toBeTruthy()
    expect(screen.getByText(/不能编辑/)).toBeTruthy()

    expect(Boolean(screen.queryByText(/评论和附件/))).toBe(
      !showPhone || !showEmail,
    )
  },
)

it('正式投递保留固定版本及投递记录提示', () => {
  render(
    <PurposeFields
      purpose='application'
      showPhone
      showEmail
      onPurposeChange={vi.fn()}
      onShowPhoneChange={vi.fn()}
      onShowEmailChange={vi.fn()}
    />,
  )

  expect(screen.getByText(/固定版本.*单独记录投递/)).toBeTruthy()
  expect(screen.queryByText(/随编辑更新/)).toBeNull()
})
