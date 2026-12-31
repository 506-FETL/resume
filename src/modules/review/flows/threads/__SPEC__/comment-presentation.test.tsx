// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { CommentBody } from '../components/comment-body'
import { CommentSourceSelector } from '../components/composer/comment-source-selector'
import { ResumeCommentContext } from '../comment-actions-provider'
import { createCommentSession } from '@/modules/review/adapters/comments-service'
import { createResumeCommentStore } from '@/modules/review/ui/store/create-store'
import { bootstrap, date, owner } from './fixtures'

const media = vi.hoisted(() => ({ reduced: true }))

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: () => media.reduced,
}))

vi.mock('@/lib/transport/supabase/client', async () => ({
  default: await import('@/modules/review/flows/threads/__SPEC__/client'),
}))

const finish = vi.fn()

beforeEach(() => {
  const style = document.createElement('style')

  style.id = 'comment-body-height'
  style.textContent = 'p{line-height:20px}'
  document.head.append(style)

  Object.assign(Element.prototype, {
    getAnimations: () => (media.reduced ? [] : [{ finish }]),
  })
})

afterEach(() => {
  cleanup()
  document.getElementById('comment-body-height')?.remove()
  Reflect.deleteProperty(Element.prototype, 'getAnimations')
})

test('长评论只在超过六行时折叠，键盘进入链接自动展开，运行中切换减少动效结束过渡', () => {
  media.reduced = false

  const height = vi
    .spyOn(Element.prototype, 'scrollHeight', 'get')
    .mockReturnValue(120)

  const { rerender } = render(<CommentBody body='刚好六行' />)

  expect(screen.queryByRole('button')).toBeNull()
  height.mockReturnValue(140)

  const text =
    '请参考 https://example.invalid 也可联系 mailto:user@example.invalid'

  rerender(<CommentBody body={text} />)

  const toggle = screen.getByRole('button', { name: '展开全文' })
  const [site, email] = screen.getAllByRole('link')

  expect(site).toHaveAttribute('rel', 'noreferrer noopener')
  expect(email).not.toHaveAttribute('target')
  act(() => site.focus())
  expect(toggle).toHaveAttribute('aria-expanded', 'true')
  fireEvent.click(toggle)
  expect(site.parentElement).not.toHaveClass('line-clamp-6')
  Object.assign(Element.prototype, { getAnimations: () => [{ finish }] })
  finish.mockClear()
  media.reduced = true
  rerender(<CommentBody body={text} />)
  expect(finish).toHaveBeenCalledTimes(3)
  expect(site.parentElement).toHaveClass('line-clamp-6')
})

test('历史版本按来源选择，切换后重新加载期间禁止继续操作', async () => {
  const store = createResumeCommentStore()

  store.getState().replaceScope(bootstrap())

  const { client, prepareActor } = createCommentSession(owner)
  const onChange = vi.fn()

  const props = {
    options: [
      { kind: 'working', key: 'working', label: '当前' },
      ...[4, 5].map(
        (id) =>
          ({
            kind: 'history',
            key: `history:${id}`,
            label: '历史版' + id,
            historyVersionId: id,
            versionNo: id,
            projectionReferenceDate: date,
          }) as const,
      ),
    ],
    value: 'working',
    onChange,
  } as const

  function selector(loading: boolean) {
    return (
      <ResumeCommentContext
        value={{ client, prepareActor, store, refreshThreads: async () => {} }}
      >
        <CommentSourceSelector
          {...props}
          options={[...props.options]}
          loading={loading}
        />
      </ResumeCommentContext>
    )
  }

  const { rerender } = render(selector(false))

  fireEvent.keyDown(screen.getByRole('combobox'), { key: 'ArrowDown' })

  expect(
    await screen.findByRole('option', { name: '历史版5' }),
  ).toBeInTheDocument()

  fireEvent.click(screen.getByRole('option', { name: '历史版4' }))
  expect(onChange).toHaveBeenCalledWith('history:4')
  rerender(selector(true))
  expect(screen.getByRole('combobox')).toBeDisabled()
})

vi.mock('@/modules/identity/store/account', () => ({
  accountIdentity: { getState: () => ({ userId: 'me' }), subscribe: vi.fn() },
}))
