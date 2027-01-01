import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { useResumePreviewStore } from '../preview-cache'
import { resumePreviewKey, type ResumePreviewPaper } from '../preview-types'

const { read, loadDefinition, generate } = vi.hoisted(() => ({
  read: vi.fn(),
  loadDefinition: vi.fn(),
  generate: vi.fn(),
}))

vi.mock('@/modules/resume/adapters/supabase/owned-content', () => ({
  readOwnedRenderSource: read,
}))

vi.mock('@/modules/template/adapters/source', () => ({
  resumeTemplateSource: { getTemplateVersion: loadDefinition },
}))

vi.mock('../components/resume-focus-preview/generate-preview', () => ({
  generateResumePreview: generate,
}))

const state = useResumePreviewStore.getState

const request = {
  accountId: 'owner',
  resumeId: '10101010-1234-1234-1234-123456789abc',
  updatedAt: '2026-12-18',
}

const template = {
  source: 'official',
  templateId: 'default',
  templateVersion: 3,
}

const paper = {
  html: '',
  width: 210,
  height: 297,
}

beforeEach(() => {
  vi.clearAllMocks()
  loadDefinition.mockResolvedValue(template)
  read.mockResolvedValue({ template_binding: template })
  generate.mockResolvedValue(paper)
})

afterEach(() => {
  useResumePreviewStore.setState({ entries: {} })
  vi.restoreAllMocks()
})

test('缩略图和放大各排版一次，只读一次正文和已绑定的模板', async () => {
  const thumb = { ...request, thumbnail: true }
  const releaseThumb = state().acquire(thumb)

  await vi.dynamicImportSettled()

  expect(state().entries[resumePreviewKey(thumb)].status).toBe('ready')

  const releaseFull = state().acquire(request)

  await vi.dynamicImportSettled()

  expect(state().entries[resumePreviewKey(request)].status).toBe('ready')

  expect(read).toHaveBeenCalledExactlyOnceWith(
    request.resumeId,
    'owner',
    expect.any(AbortSignal),
  )

  expect(loadDefinition).toHaveBeenCalledExactlyOnceWith({
    templateId: 'default',
    templateVersion: 3,
  })

  expect(generate.mock.calls.map((call) => call[4])).toEqual([true, false])

  releaseFull()
  releaseThumb()
})

test('不同账户不共用预览，离屏卡片取消排版或跳过读取正文', async () => {
  let finish!: (value: ResumePreviewPaper) => void

  generate.mockReturnValueOnce(
    new Promise<ResumePreviewPaper>((resolve) => {
      finish = resolve
    }),
  )

  read.mockResolvedValue({ template_binding: template })

  const other = { ...request, accountId: 'other' }
  const queued = { ...request, updatedAt: '2026-12-20' }

  const releaseCurrent = state().acquire(request)

  await vi.dynamicImportSettled()
  expect(generate).toHaveBeenCalledOnce()

  const releaseOther = state().acquire(other)

  const release = state().acquire(queued)

  expect(state().entries[resumePreviewKey(queued)].status).toBe('queued')
  release()
  expect(state().entries[resumePreviewKey(queued)]).toBeUndefined()
  expect(read).toHaveBeenCalledTimes(1)
  releaseCurrent()
  expect(generate.mock.calls[0][2].aborted).toBe(true)
  finish(paper)

  await vi.waitFor(() =>
    expect(state().entries[resumePreviewKey(other)].status).toBe('ready'),
  )

  expect(state().entries[resumePreviewKey(request)]).toBeUndefined()

  expect(read).toHaveBeenLastCalledWith(
    request.resumeId,
    'other',
    expect.any(AbortSignal),
  )

  releaseOther()
})
