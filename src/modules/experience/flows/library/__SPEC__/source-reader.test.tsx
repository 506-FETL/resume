// @vitest-environment jsdom
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import QueryProvider from '@/lib/data/query-provider'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { ExperienceSourceReader } from '../source-reader'
import FileCitationView from '../file-citation-view'

const { read, content } = vi.hoisted(() => ({
  read: vi.fn(),
  content: vi.fn(),
}))

vi.mock('@/modules/experience/store', () => ({
  useExperienceSourcesStore: Object.assign(
    (select: (s: object) => unknown) =>
      select({ ownerId: 'owner', generation: 0, revision: 1 }),
    { getState: () => ({ read }) },
  ),
}))

vi.mock('@/modules/experience/adapters/remote/api', () => ({
  readExperienceSource: read,
}))

vi.mock('@/modules/experience/flows/read-content', () => ({
  readExperienceContent: content,
}))

const version = { id: 'v1' }
const first = { id: 'first', text: '第一段经历', page: 2 }
const second = { id: 'second', text: '第二段经历', page: 3 }
const initial = { version, blocks: [first], hasMore: true }

afterEach(() => {
  client.clear()
  content.mockReset()
  read.mockReset()
  vi.unstubAllGlobals()
})

test('按首次响应锁定版本，下一页失败保留原文，重试按段落编号去重', async () => {
  const loaded = vi.fn()

  content
    .mockImplementationOnce(async ({ onMetadata }) => {
      onMetadata({ version })

      return initial
    })
    .mockRejectedValueOnce(new Error('暂时不可用'))
    .mockResolvedValueOnce({
      version,
      blocks: [first, second],
      warning: '部分段落未识别',
      hasMore: false,
    })

  render(<ExperienceSourceReader sourceId='a' onLoaded={loaded} />)
  fireEvent.click(await screen.findByRole('button', { name: '继续读取原文' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('暂时不可用')
  expect(screen.getByText(first.text)).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: '重新读取' }))
  expect(await screen.findByText(second.text)).toBeVisible()
  expect(screen.getAllByText(first.text)).toHaveLength(1)

  expect(content.mock.calls[2][0]).toMatchObject({
    offset: 1,
    versionId: 'v1',
    refresh: true,
  })

  expect(loaded.mock.calls[0][0]).toEqual({ version })
  expect(loaded.mock.calls.at(-1)?.[0].blocks).toEqual([first, second])
  expect(screen.queryByText('继续读取原文')).toBeNull()
})

test('连续阅读在底部进入视口时续读，切换资料取消请求并忽略旧结果', async () => {
  let intersect!: () => void
  const observe = vi.fn()
  const disconnect = vi.fn()

  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: (entries: unknown[]) => void) {
        intersect = () => callback([{ isIntersecting: true }])
      }
      observe = observe
      disconnect = disconnect
    },
  )

  let resolve!: (data: unknown) => void

  content
    .mockResolvedValueOnce(initial)
    .mockReturnValueOnce(
      new Promise((done) => {
        resolve = done
      }),
    )
    .mockResolvedValueOnce({ version, blocks: [second], hasMore: false })

  const { rerender } = render(
    <ExperienceSourceReader sourceId='a' continuous />,
  )

  await screen.findByText(first.text)

  const more = await screen.findByRole('button', { name: '继续读取原文' })

  await waitFor(() => expect(observe).toHaveBeenCalledWith(more))
  act(intersect)
  expect(content.mock.calls[1][0].offset).toBe(1)
  rerender(<ExperienceSourceReader sourceId='b' continuous />)
  expect(content.mock.calls[1][0].signal.aborted).toBe(true)
  expect(disconnect).toHaveBeenCalled()

  await act(async () => {
    resolve(initial)
  })

  expect(await screen.findByText(second.text)).toBeVisible()
  expect(screen.queryByText(first.text)).toBeNull()
})

test('引用页单独定位段落，失败后刷新定位，正文不重复请求', async () => {
  const scroll = vi.spyOn(Element.prototype, 'scrollIntoView')

  content
    .mockResolvedValueOnce({ ...initial, hasMore: false })
    .mockRejectedValueOnce(new Error('定位失败'))
    .mockResolvedValueOnce({ version, blocks: [second] })

  render(<ExperienceSourceReader sourceId='a' blockId='second' />)
  fireEvent.click(await screen.findByRole('button', { name: '重试定位' }))
  expect(await screen.findByText('引用段落 · 第 3 页')).toBeVisible()
  expect(scroll).toHaveBeenCalledWith({ behavior: 'instant', block: 'nearest' })

  expect(content).toHaveBeenLastCalledWith(
    expect.objectContaining({
      versionId: 'v1',
      blockIds: ['second'],
      refresh: true,
    }),
  )

  expect(screen.getByText(first.text)).toBeVisible()
})

test('引用资料读取失败可以重试，纯文字资料沿用原文阅读器', async () => {
  read.mockRejectedValueOnce('failed').mockResolvedValueOnce({ version })
  content.mockResolvedValueOnce({ ...initial, hasMore: false })

  render(<FileCitationView sourceId='a' versionId='v1' />, {
    wrapper: QueryProvider,
  })

  fireEvent.click(await screen.findByRole('button', { name: /重试|重新/ }))
  await waitFor(() => expect(read).toHaveBeenCalledTimes(2))

  expect(read).toHaveBeenLastCalledWith(
    expect.objectContaining({ sourceId: 'a', versionId: 'v1' }),
  )

  expect(await screen.findByText(first.text)).toBeVisible()
})
