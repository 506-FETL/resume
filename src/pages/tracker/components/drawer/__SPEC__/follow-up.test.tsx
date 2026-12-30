// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { followUpPeriod } from '@/modules/tracker/contracts/follow-up'
import { job } from '../../../__SPEC__/board-fixture'
import store from '../../../store'
import Contacts from '../contacts'
import NextActionSection from '../next-action'

afterEach(() => {
  store.setState(store.getInitialState(), true)
})

test('修改安排失败保留事项和日期，重试后回到编辑安排', async () => {
  const user = userEvent.setup()

  const saved = {
    ...job('applied', 'applied'),
    next_action: '询问投递结果',
    next_action_date: '2026-12-24',
  }

  const saveJobFields = vi
    .fn()
    .mockRejectedValueOnce(new Error('保存失败'))
    .mockResolvedValueOnce(undefined)

  store.setState({
    saveJobFields,
    queryPeriod: followUpPeriod(new Date(2026, 11, 25, 9)),
  })

  render(<NextActionSection job={saved} />)

  expect(screen.getByText('逾期 1 天')).toBeVisible()

  const trigger = screen.getByRole('button', { name: '编辑跟进安排' })

  await user.click(trigger)

  const input = screen.getByRole('textbox', { name: '跟进事项' })

  await user.type(input, '和进度{Enter}')
  await waitFor(() => expect(input).toBeEnabled())
  await waitFor(() => expect(screen.getByText('未保存')).toBeVisible())
  expect(input).toHaveValue('询问投递结果和进度')

  expect(
    screen.getByRole('button', { name: '跟进日期：2026-12-24' }),
  ).toBeVisible()

  await user.click(screen.getByRole('button', { name: '保存跟进' }))
  expect(saveJobFields).toHaveBeenCalledTimes(2)

  expect(saveJobFields).toHaveBeenLastCalledWith(
    saved.id,
    { next_action: '询问投递结果和进度', next_action_date: '2026-12-24' },
    saved.workflow_revision,
  )

  await waitFor(() => expect(trigger).toHaveFocus())
})

test('从联系人行查看和复制联系方式，按 Esc 回焦后仍能进入编辑', async () => {
  const user = userEvent.setup()

  const contact = {
    id: 'contact',
    name: '示例联系人',
    role: '校园招聘',
    channel: 'contact@example.com',
    note: '',
  }

  render(<Contacts jobId='demo' storedContacts={[contact]} />)

  const trigger = screen.getByRole('button', {
    name: '查看示例联系人的联系方式',
  })

  await user.click(trigger)

  const dialog = await screen.findByRole('dialog', { name: '联系方式' })

  expect(within(dialog).getByText(contact.channel)).toBeVisible()
  await user.click(within(dialog).getByRole('button', { name: '复制联系方式' }))
  expect(await navigator.clipboard.readText()).toBe(contact.channel)
  await user.keyboard('{Escape}')
  await waitFor(() => expect(trigger).toHaveFocus())
  await user.keyboard('{Shift>}{Tab}{/Shift}{Enter}')

  expect(screen.getByRole('textbox', { name: '姓名' })).toHaveValue(
    contact.name,
  )

  await user.click(screen.getByRole('button', { name: '取消' }))

  expect(
    screen.getByRole('button', { name: '编辑联系人示例联系人' }),
  ).toHaveFocus()
})
