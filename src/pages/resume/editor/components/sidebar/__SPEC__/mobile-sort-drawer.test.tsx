// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { Button } from '@/components/ui/button'
import { MobileSortDrawer } from '../mobile-sort-drawer'

vi.mock('../../../const', () => ({
  ITEMS: [
    { id: 'basics', label: '基本信息' },
    { id: 'work_experience', label: '工作经历' },
    { id: 'job_intent', label: '求职意向' },
  ],
}))

test('显隐和键盘排序一起确认，取消后保留原顺序与开关，基本信息固定', async () => {
  const user = userEvent.setup()
  const toggle = vi.fn()
  const confirm = vi.fn()

  render(
    <MobileSortDrawer
      trigger={<Button>管理栏目</Button>}
      visibilityState={{ work_experience: true }}
      order={['basics', 'job_intent', 'work_experience']}
      onConfirm={confirm}
      onToggleVisibility={toggle}
    />,
  )

  const trigger = screen.getByRole('button', { name: '管理栏目' })

  await user.click(trigger)

  const workSwitch = await screen.findByRole('switch', {
    name: '工作经历栏目可见',
  })

  expect(workSwitch).not.toBeChecked()
  expect(screen.queryByRole('switch', { name: '基本信息栏目可见' })).toBeNull()
  await user.click(workSwitch)
  await user.click(screen.getByRole('button', { name: '取消' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(confirm).not.toHaveBeenCalled()
  expect(toggle).not.toHaveBeenCalled()
  await user.click(trigger)

  const restored = await screen.findByRole('switch', {
    name: '工作经历栏目可见',
  })

  expect(restored).not.toBeChecked()
  await user.click(restored)
  screen.getByRole('button', { name: '拖动 工作经历' }).focus()
  await user.keyboard('{ArrowUp}')
  await user.click(screen.getByRole('button', { name: '确认' }))

  expect(confirm).toHaveBeenCalledWith([
    'basics',
    'work_experience',
    'job_intent',
  ])

  expect(toggle).toHaveBeenCalledExactlyOnceWith('work_experience')
})
