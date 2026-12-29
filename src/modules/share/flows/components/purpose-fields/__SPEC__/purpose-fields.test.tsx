// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import PurposeFields, { PurposePicker } from '..'
import { formatSharedContacts } from '@/modules/share/flows/presentation'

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
        showPhone={showPhone}
        showEmail={showEmail}
        allowComments
        onAllowCommentsChange={vi.fn()}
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

    const comments = screen.getByRole('switch', { name: /允许评论/ })

    expect(comments).toBeChecked()
    expect(comments).toBeEnabled()
    expect(comments).not.toHaveAttribute('aria-describedby')
  },
)

it('用途使用单选控件，正式投递不重复显示长说明', () => {
  render(
    <PurposePicker
      purpose='application'
      disabled={false}
      onPurposeChange={vi.fn()}
    />,
  )

  expect(screen.getByRole('radio', { name: '正式投递' })).toBeChecked()
  expect(screen.getAllByRole('radio')).toHaveLength(3)
  expect(screen.queryByText(/单独记录投递/)).toBeNull()
})
