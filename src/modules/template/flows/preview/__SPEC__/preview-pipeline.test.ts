import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { useResumePreviewStore } from '../preview-cache'
import { resumePreviewKey, type ResumePreviewPaper } from '../preview-types'

const { read, subscribe, loadDefinition, generate } = vi.hoisted(() => ({
  read: vi.fn(),
  subscribe: vi.fn(),
  loadDefinition: vi.fn(),
  generate: vi.fn(),
}))

vi.mock('@/modules/identity/store', () => ({
  default: { getState: () => ({ currentUser: { id: 'owner' } }), subscribe },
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
  objectUrls: ['blob:preview'],
}

beforeEach(() => {
  vi.clearAllMocks()
  loadDefinition.mockResolvedValue(template)
  onUserChange({ currentUser: { id: 'owner' } })
  read.mockResolvedValue({ template_binding: template })
  generate.mockResolvedValue(paper)
})

afterEach(() => {
  onUserChange({ currentUser: null })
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
  await vi.dynamicImportSettled()
  expect(generate).toHaveBeenCalledOnce()
  state().acquire(other)

  const release = state().acquire(queued)

  expect(state().entries[resumePreviewKey(queued)].status).toBe('queued')
  release()
  expect(state().entries[resumePreviewKey(queued)]).toBeUndefined()
  expect(read).toHaveBeenCalledTimes(1)
  onUserChange({ currentUser: { id: 'other' } })
  expect(generate.mock.calls[0][2].aborted).toBe(true)
  finish(paper)

  await vi.waitFor(() =>
    expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:preview'),
  )

  expect(state()).toMatchObject({ accountId: 'other', entries: {} })
})
