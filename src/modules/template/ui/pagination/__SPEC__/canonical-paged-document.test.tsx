// @vitest-environment jsdom
import { act, render } from '@testing-library/react'
import { expect, it, afterEach, vi } from 'vitest'
import { RESUME_FONT_FAMILIES } from '@/modules/resume/contracts/schema/config/font'
import { ResumeThumbnailContext } from '../../runtime/thumbnail-context'
import { definition } from '../../runtime/__SPEC__/fixture'
import CanonicalPagedDocument from '../canonical-paged-document'

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

it('测量区与预览页共享字体和区域，稳定后输出打印签名，卸载释放引用', async () => {
  vi.useFakeTimers()

  const range = document.createRange.bind(document)

  vi.spyOn(document, 'createRange').mockImplementation(() => {
    const current = range()

    Object.defineProperty(current, 'getClientRects', {
      value: () => [new DOMRect(10, 10, 60, 16)],
    })

    return current
  })

  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: HTMLElement) {
      if (this.hasAttribute('data-resume-region-viewport'))
        return new DOMRect(10, 10, 190, 277)
      if (this.hasAttribute('data-resume-region-source'))
        return new DOMRect(10, 10, 190, 120)

      return new DOMRect(0, 0, 210, 297)
    },
  )

  const state = vi.fn(),
    source = vi.fn()

  const root = { current: null as HTMLDivElement | null }

  const { unmount } = render(
    <ResumeThumbnailContext value>
      <CanonicalPagedDocument
        definition={definition}
        appearance={{
          ...definition.appearanceDefaults,
          font: { fontSize: 14, fontFamily: RESUME_FONT_FAMILIES.wenkai },
        }}
        contentVersion={{}}
        onStateChange={state}
        sourceRef={source}
        documentRef={root}
        commentOverlayRoot
      >
        <span>简历正文</span>
      </CanonicalPagedDocument>
    </ResumeThumbnailContext>,
  )

  await act(async () => {
    await vi.advanceTimersByTimeAsync(120)
  })

  expect(source.mock.lastCall?.[0]).toHaveTextContent('简历正文')

  expect(state.mock.lastCall?.[0]).toMatchObject({
    status: 'ready',
    error: null,
    fontFamily: 'system-ui',
    fontWeights: [500, 700],
  })

  expect(root.current).toHaveAttribute('data-layout-signature')

  expect(
    root.current?.querySelector('[data-resume-page-clip=main]'),
  ).toHaveTextContent('简历正文')

  expect(
    root.current?.querySelectorAll('[data-comment-overlay-root]'),
  ).toHaveLength(1)

  unmount()
  expect(source).toHaveBeenLastCalledWith(null)
  expect(root.current).toBeNull()
  expect(document.querySelector('[data-resume-measurement-source]')).toBeNull()
})
