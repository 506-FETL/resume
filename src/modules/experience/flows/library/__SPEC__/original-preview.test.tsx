// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, expect, test, vi } from 'vitest'
import ImagePreview from '../../original-preview/image-preview'
import SpreadsheetPreview from '../../original-preview/spreadsheet/spreadsheet-preview'
import PagePreview from '../file-citation-view/page-preview'

const { session, scale, original, renderPage } = vi.hoisted(() => ({
  session: { open: vi.fn(), preview: vi.fn(), dispose: vi.fn() },
  scale: vi.fn(),
  original: vi.fn(),
  renderPage: vi.fn(),
}))

vi.mock('@/modules/experience/adapters/files/spreadsheet-session', () => ({
  createSpreadsheetSession: () => session,
}))

vi.mock('@/modules/experience/flows/sources', () => ({
  useExperienceSourcesStore: { getState: () => ({ original }) },
}))

vi.mock('@/modules/experience/adapters/file-view/render', () => ({
  isOfficeFileView: (name: string) => name.endsWith('.xlsx'),
  renderExperienceFileView: renderPage,
}))

vi.mock('react-photo-view', () => ({
  PhotoSlider: ({
    overlayRender,
  }: {
    overlayRender: (o: object) => ReactNode
  }) => overlayRender({ scale: 1.2, onScale: scale }),
}))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

test('图片预览缩放有下限，关闭回焦，替换与卸载分别释放各自地址', async () => {
  const revoke = vi.fn()

  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = vi
        .fn()
        .mockReturnValueOnce('blob:first')
        .mockReturnValueOnce('blob:second')
      static revokeObjectURL = revoke
    },
  )

  const { rerender, unmount } = render(
    <ImagePreview blob={new Blob()} name='项目图' />,
  )

  const button = screen.getByRole('button', { name: '放大查看 项目图' })

  fireEvent.click(button)
  fireEvent.click(await screen.findByRole('button', { name: '缩小图片' }))
  expect(scale).toHaveBeenCalledWith(1)
  fireEvent.click(screen.getByRole('button', { name: '放大图片' }))
  expect(scale).toHaveBeenLastCalledWith(1.7)
  fireEvent.click(screen.getByRole('button', { name: '关闭图片预览' }))
  await waitFor(() => expect(button).toHaveFocus())
  rerender(<ImagePreview blob={new Blob()} name='替换图' />)
  expect(revoke).toHaveBeenCalledWith('blob:first')
  fireEvent.error(screen.getByRole('img', { name: '替换图' }))
  expect(screen.getByRole('alert')).toHaveTextContent('下载原件')
  unmount()
  expect(revoke).toHaveBeenLastCalledWith('blob:second')
})

test('表格读取和分页失败可重试，单元格合并保留，图片和样式移除，切表时不混入上一页', async () => {
  let visible!: () => void
  const observe = vi.fn()

  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(fn: (entries: unknown[]) => void) {
        visible = () => fn([{ isIntersecting: true }])
      }
      observe = observe
      disconnect() {}
    },
  )

  session.open
    .mockRejectedValueOnce(new Error('解析失败'))
    .mockResolvedValueOnce(['收入', '费用'])

  session.preview
    .mockRejectedValueOnce(new Error('数据加载失败'))
    .mockResolvedValueOnce({
      page: 0,
      pages: 2,
      range: 'A1:B1',
      html: '<table><tr><td colspan="2" style="color:red">合计<img alt="图" /></td></tr></table>',
    })
    .mockResolvedValueOnce({
      page: 1,
      pages: 2,
      range: 'A2:A2',
      html: '<table><tr><td>第二行</td></tr></table>',
    })
    .mockResolvedValueOnce({ page: 0, pages: 1, html: '' })

  const { unmount } = render(
    <SpreadsheetPreview blob={new Blob()} name='统计.XLSX' />,
  )

  fireEvent.click(await screen.findByRole('button', { name: '重新预览' }))
  fireEvent.click(await screen.findByRole('button', { name: '重试' }))

  const cell = await screen.findByRole('cell', { name: '合计' })

  expect(cell).toHaveAttribute('colspan', '2')
  expect(cell).not.toHaveAttribute('style')
  expect(cell.querySelector('img')).toBeNull()
  await waitFor(() => expect(observe).toHaveBeenCalled())
  act(visible)
  await screen.findByText('第二行')
  expect(session.preview).toHaveBeenLastCalledWith('收入', 1)
  fireEvent.keyDown(screen.getByRole('combobox'), { key: 'ArrowDown' })
  fireEvent.click(await screen.findByRole('option', { name: '费用' }))
  expect(await screen.findByText('这个工作表没有内容。')).toBeInTheDocument()
  expect(screen.queryByText('第二行')).toBeNull()
  unmount()
  expect(session.dispose).toHaveBeenCalledTimes(2)
})

test('指定工作表时使用固定版本的转换页，失败仅重试该页且不下载原文件', async () => {
  renderPage
    .mockRejectedValueOnce(new Error('转换失败'))
    .mockResolvedValueOnce({ dataUrl: 'data:,', pageCount: 2, label: '进度表' })

  render(
    <PagePreview
      sourceId='doc'
      versionId='v2'
      name='统计.xlsx'
      initialPage={2}
      mime={null}
      sheet='进度表'
    />,
  )

  fireEvent.click(await screen.findByRole('button', { name: '重新预览' }))

  expect(
    await screen.findByRole('img', { name: '统计.xlsx · 进度表' }),
  ).toBeVisible()

  expect(renderPage).toHaveBeenLastCalledWith(
    undefined,
    '统计.xlsx',
    { sourceId: 'doc', versionId: 'v2', page: 2, sheet: '进度表' },
    expect.any(AbortSignal),
    null,
  )

  expect(original).not.toHaveBeenCalled()
})
