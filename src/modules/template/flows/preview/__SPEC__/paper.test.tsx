// @vitest-environment jsdom
import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import { DEFAULT_RESUME_APPEARANCE } from '@/modules/resume/contracts/schema/config/appearance'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { EditorOpening } from '../components/editor-opening'
import ResumeFocusPreview from '../components/resume-focus-preview'
import PreviewGenerator from '../components/resume-focus-preview/preview-generator'
import ScaledReadonlyPreview from '../../components/resume/scaled-readonly-preview'
import ScaledResumeDocument from '@/modules/template/ui/pagination/scaled-resume-document'
import type { TemplateResumeData } from '@/modules/template/ui/runtime/context/resume-data-context'
import { warmPreviewFont } from '@/modules/template/ui/preview/preview-font'
import { resumePreviewKey } from '../preview-types'

const { settings, retryTemplate, preview, release } = vi.hoisted(() => {
  const release = vi.fn()

  return {
    settings: { error: false, page: true, resumeId: 'r', definition: {} },
    retryTemplate: vi.fn(),
    preview: {
      acquire: vi.fn(() => release),
      retry: vi.fn(),
      entries: {} as Record<string, unknown>,
    },
    release,
  }
})

vi.mock('@/modules/resume/store/current', () => ({
  default: (select: (s: object) => unknown) => select(settings),
}))

vi.mock('../preview-cache', () => ({
  useResumePreviewStore: (select: (s: object) => unknown) => select(preview),
}))

vi.mock(
  '@/modules/template/flows/preview/use-resolved-resume-template',
  () => ({
    useResolvedResumeTemplate: () => ({
      resource: settings.error
        ? { status: 'error', error: new Error('模板读取失败') }
        : { status: 'ready', data: settings.definition },
      retry: retryTemplate,
    }),
  }),
)

vi.mock('@/modules/template/ui/runtime/ResumeTemplateRuntime', () => ({
  ResumeTemplateRuntime: () => null,
}))

vi.mock('@/modules/template/ui/pagination/scaled-resume-document', () => ({
  default: vi.fn(() => null),
}))

vi.mock('@/modules/template/ui/runtime/context/resume-data-context', () => ({
  buildTemplateResumeData: () => ({}),
}))

vi.mock('@/modules/template/ui/pagination/canonical-paged-document', () => ({
  default: ({
    documentRef,
    sourceRef,
    onStateChange,
  }: {
    documentRef: React.Ref<HTMLDivElement>
    sourceRef: React.Ref<HTMLDivElement>
    onStateChange: (s: object) => void
  }) => (
    <div ref={documentRef}>
      <div ref={sourceRef} data-source='' />
      {settings.page && (
        <div data-resume-page='' style={{ width: 700, height: 990 }}>
          <img src='blob:one' alt='头像' title='示例 blob:one' />
          <span title='blob:说明'>简历</span>
          <img src='blob:one' alt='头像副本' />
          <img src='blob:two' alt='图标' />
          <div data-resume-comment-ui=''>不应出现的评论</div>
        </div>
      )}
      <button onClick={() => onStateChange({ status: 'ready' })}>就绪</button>
      <button
        onClick={() => onStateChange({ status: 'error', error: '排版失败' })}
      >
        失败
      </button>
    </div>
  ),
}))

const request = { resumeId: 'r', accountId: 'me', updatedAt: 'now' }
const key = resumePreviewKey(request)

const props = () => ({
  projectionReferenceDate: '2026-12-23',
  snapshot: {} as PersistedResumeSnapshot,
  signal: new AbortController().signal,
  retry: true,
  onReady: vi.fn(),
  onError: vi.fn(),
})

const revoke = vi.fn()

beforeEach(() => {
  settings.definition = {}
  settings.error = false
  settings.page = true
  settings.resumeId = 'r'
  preview.entries = {}

  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = vi
        .fn()
        .mockReturnValueOnce('blob:owned1')
        .mockReturnValueOnce('blob:owned2')
      static revokeObjectURL = revoke
    },
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  Reflect.deleteProperty(document, 'fonts')
})

test('只捕获一次纸张，去掉评论并按原地址去重，缓存独立持有图片和尺寸', async () => {
  const fetch = vi.fn(async () => new Response('abc'))

  vi.stubGlobal('fetch', fetch)

  const input = props()
  const { container } = render(<PreviewGenerator {...input} />)

  expect(container.querySelector<HTMLElement>('[data-source]')?.inert).toBe(
    true,
  )

  fireEvent.click(screen.getByText('就绪'))
  fireEvent.click(screen.getByText('就绪'))
  await waitFor(() => expect(input.onReady).toHaveBeenCalledOnce())

  const paper = input.onReady.mock.calls[0][0]

  expect(paper).toMatchObject({
    width: 700,
    height: 990,
    objectUrls: ['blob:owned1', 'blob:owned2'],
  })

  expect(paper.html).not.toContain('评论')
  expect(paper.html).toContain('title="示例 blob:one"')
  expect(paper.html).toContain('title="blob:说明"')
  expect(paper.html.match(/blob:owned1/g)).toHaveLength(2)
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(revoke).not.toHaveBeenCalled()
})

test('预览分页不序列化模板正文', () => {
  const toJSON = vi.fn()

  settings.definition = { toJSON }

  const input = props()
  const { rerender } = render(<PreviewGenerator {...input} />)

  rerender(<PreviewGenerator {...input} retry={false} />)
  expect(toJSON).not.toHaveBeenCalled()
})

test('只读预览的样式类变化复用分页，正文、外观、日期和模板变更各自触发更新', () => {
  const toJSON = vi.fn()
  const data = { toJSON } as unknown as TemplateResumeData
  const spacing = { ...DEFAULT_RESUME_APPEARANCE.spacing, pageMargin: 28 }

  const input = {
    data,
    appearance: { spacing },
    projectionReferenceDate: '2026-12-23',
  }

  const { rerender } = render(<ScaledReadonlyPreview {...input} />)

  const page = () => vi.mocked(ScaledResumeDocument).mock.lastCall![0]
  const version = () => page().contentVersion

  const initial = version()

  expect(page().appearance).toEqual({ ...DEFAULT_RESUME_APPEARANCE, spacing })
  expect(initial).toMatchObject({ appearance: page().appearance })
  rerender(<ScaledReadonlyPreview {...input} className='visible' />)
  expect(version()).toBe(initial)

  for (const [index, change] of [
    { data: { ...data } },
    { appearance: {} },
    { projectionReferenceDate: '2026-12-24' },
    { definition: {} },
  ].entries()) {
    const previous = version()

    if (change.definition) settings.definition = change.definition
    else Object.assign(input, change)

    rerender(<ScaledReadonlyPreview {...input} className={String(index)} />)
    expect(version()).not.toBe(previous)
  }

  expect(toJSON).not.toHaveBeenCalled()
})

test('第二张图片读取失败只释放已经复制的第一张，不缓存不完整预览', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(new Response('a'))
      .mockRejectedValueOnce(new Error('读取失败')),
  )

  const input = props()

  render(<PreviewGenerator {...input} />)
  fireEvent.click(screen.getByText('就绪'))
  await waitFor(() => expect(input.onError).toHaveBeenCalledOnce())
  expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:owned1')
  expect(input.onReady).not.toHaveBeenCalled()
})

test('模板自动重试仅一次，区分模板、排版和缺失纸页', () => {
  settings.error = true
  retryTemplate.mockResolvedValue(undefined)

  const input = props()
  const { rerender } = render(<PreviewGenerator {...input} />)

  rerender(<PreviewGenerator {...input} />)
  expect(retryTemplate).toHaveBeenCalledOnce()
  expect(input.onError).toHaveBeenCalledWith(new Error('模板读取失败'))
  settings.error = false
  settings.page = false
  rerender(<PreviewGenerator {...input} />)
  fireEvent.click(screen.getByText('失败'))
  expect(input.onError).toHaveBeenLastCalledWith(new Error('排版失败'))
  fireEvent.click(screen.getByText('就绪'))
  expect(input.onError).toHaveBeenLastCalledWith(new Error('预览未生成纸页'))
})

test('放大预览可重试，打开编辑器仅接管同一简历的缓存，切走释放并隐藏原预览', () => {
  preview.entries[key] = { status: 'error', request }

  const { rerender } = render(<ResumeFocusPreview {...request} />)

  expect(preview.acquire).toHaveBeenCalledOnce()
  fireEvent.click(screen.getByRole('button', { name: '重试' }))
  expect(preview.retry).toHaveBeenCalledWith(key)

  preview.entries[key] = {
    status: 'ready',
    request,
    paper: { html: '<p>简历正文</p>', width: 700, height: 990 },
  }

  rerender(<EditorOpening request={request} previewKey={key} />)
  expect(screen.getByText('简历正文')).toBeInTheDocument()
  settings.resumeId = 'other'
  rerender(<EditorOpening request={request} previewKey={key} />)
  expect(screen.queryByText('简历正文')).toBeNull()
  expect(release).toHaveBeenCalledTimes(2)
})

test.each(['load', 'error', 'abort'])(
  '字体表未注册时等待样式表 %s，再决定是否二次加载',
  async (event) => {
    const sheet = document.createElement('link')

    sheet.rel = 'stylesheet'
    document.head.append(sheet)

    const load = vi.fn(async () => [])

    Object.assign(document, { fonts: { load } })

    const controller = new AbortController()

    const waiting = warmPreviewFont(
      { basics: { name: '测试' } },
      controller.signal,
    )

    await act(async () => {
      await Promise.resolve()
    })

    if (event === 'abort') controller.abort()
    else sheet.dispatchEvent(new Event(event))

    await waiting
    expect(load).toHaveBeenCalledTimes(event === 'abort' ? 1 : 2)
    sheet.remove()
  },
)
