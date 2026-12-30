// @vitest-environment jsdom
import { Suspense } from 'react'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { BrowserRouter, useLocation } from 'react-router-dom'
import { afterEach, expect, test, vi } from 'vitest'
import { workspaceQueryClient } from '@/lib/data/query-client'
import useLinkedPreview from '@/pages/template/components/linked-preview'
import { useTemplatePageStore as store } from '@/pages/template/store'

const read = vi.hoisted(() => vi.fn())

vi.mock('@/modules/template/adapters/source', () => ({
  resumeTemplateSource: { getTemplateCatalogEntry: read },
}))

function LinkedPreview() {
  return useLinkedPreview().feedback
}

vi.mock('@/modules/template/flows/catalog/utils', () => ({
  publishedPreview: () => ({}),
}))

const entry = {
  listed: true,
  item: { templateId: 'square-date-rail', defaultExample: {} },
}

afterEach(() => {
  cleanup()
  workspaceQueryClient.clear()
  store.setState(store.getInitialState(), true)
  window.history.replaceState(null, '', '/')
  vi.resetAllMocks()
})

async function visit(block?: Promise<void>) {
  const query = '?preview=' + entry.item.templateId

  window.history.replaceState(null, '', '/template' + query)

  block?.then(() => {
    block = undefined
  })

  function Route() {
    const { search } = useLocation()

    if (!search && block) throw block

    return <span data-search={search} />
  }

  await act(async () => {
    render(
      <BrowserRouter>
        <Suspense fallback={null}>
          <LinkedPreview />
          <Route />
        </Suspense>
      </BrowserRouter>,
    )
  })

  return query
}

test('地址已清空但路由尚未更新时，关闭预览不会再打开同一模板', async () => {
  let resume!: () => void

  const gate = new Promise<void>((resolve) => {
    resume = resolve
  })

  read.mockReturnValue(Promise.resolve(entry))

  const query = await visit(gate)

  await waitFor(() => expect(window.location.search).toBe(''))

  expect(document.querySelector('[data-search]')).toHaveAttribute(
    'data-search',
    query,
  )

  await waitFor(() => expect(store.getState().previewOpen).toBe(true))

  await act(async () => store.getState().setPreviewOpen(false))

  expect(store.getState().previewOpen).toBe(false)
  expect(read).toHaveBeenCalledTimes(1)
  await act(async () => resume())

  await act(async () => {
    window.history.pushState({ key: 'second' }, '', '/template' + query)
    window.dispatchEvent(new PopStateEvent('popstate'))
  })

  await waitFor(() => expect(store.getState().previewOpen).toBe(true))
  expect(read).toHaveBeenCalledTimes(2)
})

test('重试期间已手动切换模板，旧链接的响应不能再次打开预览', async () => {
  let finish!: (result: typeof entry) => void

  const pending = new Promise<typeof entry>((resolve) => {
    finish = resolve
  })

  read.mockRejectedValueOnce(new Error()).mockReturnValue(pending)
  await visit()
  fireEvent.click(await screen.findByRole('button', { name: '重试' }))
  expect(read).toHaveBeenCalledTimes(2)

  await act(async () => store.getState().setPreviewOpen(true))
  await act(async () => store.getState().setPreviewOpen(false))
  await act(async () => finish(entry))

  expect(store.getState().previewOpen).toBe(false)
  await waitFor(() => expect(window.location.search).toBe(''))
})
