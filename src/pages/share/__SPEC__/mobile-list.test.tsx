// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { share } from '@/modules/share/flows/__SPEC__/fixtures'
import useShareStore from '@/modules/share/flows/store'
import MobileList from '../components/mobile-list'

const { toast, toggle } = vi.hoisted(() => ({
  toast: { error: vi.fn(), success: vi.fn() },
  toggle: vi.fn(),
}))

vi.mock('@/store/user', () => {
  const user = { currentUser: { id: 'owner' }, accountRevision: 2 }

  return {
    default: Object.assign((read: (s: object) => unknown) => read(user), {
      getState: () => user,
      subscribe: vi.fn(),
    }),
  }
})

vi.mock('@/modules/share/adapters/supabase/owner-actions', () => ({
  setResumeShareActive: toggle,
  updateResumeShareSettings: vi.fn(),
  deleteResumeShare: vi.fn(),
  archiveResumeShare: vi.fn(),
}))

vi.mock('sonner', () => ({ toast }))

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: () => true,
}))

const state = useShareStore.getState
const writeText = vi.fn()
const opened = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  useShareStore.setState(useShareStore.getInitialState(), true)
  toggle.mockResolvedValue({ is_active: false })
  vi.stubGlobal('open', opened)

  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText },
    configurable: true,
  })

  Object.assign(Element.prototype, { getAnimations: () => [] })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(Element.prototype, 'getAnimations')
  Reflect.deleteProperty(navigator, 'clipboard')
})

async function click(name: string | RegExp) {
  fireEvent.click(await screen.findByRole('button', { name }))
}

test('移动列表的复制按钮不打开抽屉，空格进入操作后，管理命令都指向当前链接', async () => {
  const { rerender } = render(<MobileList shares={[share]} />)

  writeText.mockRejectedValueOnce(new Error('禁止'))
  await click('复制链接')

  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith('复制失败，请手动复制'),
  )

  await click('复制链接')
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith('链接已复制'))
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.keyDown(screen.getByRole('button', { name: /评审/ }), { key: ' ' })
  await click('编辑设置')
  expect(state().settingsShareId).toBe(share.id)
  await click('更换分享版本')
  expect(state().versionShareId).toBe(share.id)
  await click('归档分享')
  expect(state().archiveShareId).toBe(share.id)
  await click('永久删除')
  expect(state().deleteShareId).toBe(share.id)
  rerender(<MobileList shares={[{ ...share, archivedAt: share.created_at }]} />)
  expect(screen.getByRole('button', { name: '预览' })).toBeDisabled()
  expect(screen.queryByRole('button', { name: '归档分享' })).toBeNull()
  rerender(<MobileList shares={[]} />)
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
})

test('移动列表的预览使用独立窗口，关闭链接提交期间防止重复提交和 Esc 关闭，失败后可重试', async () => {
  useShareStore.setState({ pageShares: [share] })
  render(<MobileList shares={[share]} />)
  await click(/评审/)
  await click('预览')

  expect(opened).toHaveBeenCalledWith(
    location.origin + '/share/view/' + share.token,
    '_blank',
    'noopener,noreferrer',
  )

  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  await click(/评审/)

  let reject!: (e: Error) => void

  toggle.mockImplementationOnce(
    () =>
      new Promise((_, fail) => {
        reject = fail
      }),
  )

  await click('关闭链接')
  await waitFor(() => expect(toggle).toHaveBeenCalledOnce())

  const button = screen.getByRole('button', { name: /关闭链接/ })

  expect(button).toBeDisabled()
  fireEvent.keyDown(button, { key: 'Escape' })
  expect(screen.getByRole('dialog')).toBeInTheDocument()
  await act(async () => reject(new Error('离线')))
  expect(toast.error).toHaveBeenCalledWith('操作失败')
  await click('关闭链接')
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith('链接已关闭'))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
})
