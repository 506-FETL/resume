import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { useResumePreviewStore } from '../preview-cache'
import { resumePreviewKey, type ResumePreviewPaper } from '../preview-types'

const { read, subscribe, loadDefinition, fallback, generate, warm } =
  vi.hoisted(() => ({
    read: vi.fn(),
    subscribe: vi.fn(),
    loadDefinition: vi.fn(),
    fallback: vi.fn(),
    generate: vi.fn(),
    warm: vi.fn(),
  }))

vi.mock('@/store/user', () => ({
  default: { getState: () => ({ currentUser: { id: 'owner' } }), subscribe },
}))

vi.mock('@/modules/resume/adapters/supabase/read-owned-row', () => ({
  readOwnedResumeRow: read,
}))

vi.mock('@/modules/template/adapters/source/default-selection', () => ({
  resolveDefaultTemplateBinding: fallback,
}))

vi.mock('@/store/resume-template', () => ({
  useResumeTemplateStore: {
    getState: () => ({ loadDefinition, definitions: {} }),
  },
}))

vi.mock('../components/resume-focus-preview/generate-preview', () => ({
  generateResumePreview: generate,
}))

vi.mock('../../../../modules/template/ui/preview/preview-font', () => ({
  warmPreviewFont: warm,
}))

const onUserChange = subscribe.mock.calls[0][0] as (state: {
  currentUser: { id: string } | null
}) => void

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
  bytes: 100,
  objectUrls: ['blob:preview'],
}

beforeEach(() => {
  vi.clearAllMocks()
  onUserChange({ currentUser: { id: 'owner' } })
  read.mockResolvedValue({ template_binding: null })
  fallback.mockResolvedValue(template)
  generate.mockResolvedValue(paper)
})

afterEach(() => {
  onUserChange({ currentUser: null })
  vi.restoreAllMocks()
})

test('无模板的旧简历先预览缩略图再放大时，只读一次正文和默认模板，放大按规范化快照预热字体', async () => {
  const thumb = { ...request, thumbnail: true }
  const releaseThumb = state().acquire(thumb)

  await vi.waitFor(() =>
    expect(state().entries[resumePreviewKey(thumb)].status).toBe('ready'),
  )

  expect(warm).not.toHaveBeenCalled()

  const releaseFull = state().acquire(request)

  await vi.waitFor(() =>
    expect(state().entries[resumePreviewKey(request)].status).toBe('ready'),
  )

  expect(read).toHaveBeenCalledExactlyOnceWith(
    request.resumeId,
    'owner',
    expect.any(String),
    expect.any(AbortSignal),
  )

  expect(fallback).toHaveBeenCalledExactlyOnceWith(null)

  expect(loadDefinition).toHaveBeenCalledExactlyOnceWith({
    templateId: 'default',
    templateVersion: 3,
  })

  expect(generate.mock.calls.map((call) => call[4])).toEqual([true, false])

  expect(warm).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ templateBinding: template }),
    expect.any(AbortSignal),
  )

  releaseFull()
  releaseThumb()
})

test('切换账户后旧排版任务迟到只释放图片，未开始的离屏卡片不读取正文', async () => {
  const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  let finish!: (value: ResumePreviewPaper) => void

  generate.mockReturnValueOnce(
    new Promise<ResumePreviewPaper>((resolve) => {
      finish = resolve
    }),
  )

  read.mockResolvedValue({ template_binding: template })

  const other = { ...request, updatedAt: '2026-12-19' }
  const queued = { ...request, updatedAt: '2026-12-20' }

  state().acquire(request)
  await vi.waitFor(() => expect(generate).toHaveBeenCalledOnce())
  state().acquire(other)

  const release = state().acquire(queued)

  expect(state().entries[resumePreviewKey(queued)].status).toBe('queued')
  release()
  expect(state().entries[resumePreviewKey(queued)]).toBeUndefined()
  expect(read).toHaveBeenCalledTimes(2)
  expect(fallback).not.toHaveBeenCalled()
  onUserChange({ currentUser: { id: 'other' } })
  expect(generate.mock.calls[0][2].aborted).toBe(true)
  finish(paper)

  await vi.waitFor(() =>
    expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:preview'),
  )

  expect(state()).toMatchObject({ accountId: 'other', entries: {} })
})
