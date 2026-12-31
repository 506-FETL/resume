import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { listArchivePage } from '../../adapters/remote/list-page'
import { persistExperienceUpload } from '@/modules/experience/flows/upload/persist'
import { readOfficePage } from '../../adapters/file-view/office'
import { encodeView } from '../../adapters/file-view/canvas'

const io = vi.hoisted(() => {
  const chain = () => vi.fn().mockReturnThis()

  return {
    query: {
      rpc: chain(),
      single: vi.fn(),
      auth: { getSession: vi.fn() },
    },
    ownerId: 'owner' as string | null,
    save: vi.fn(),
    fetch: vi.fn(),
  }
})

vi.mock('@/lib/transport/supabase/client', () => ({ default: io.query }))

vi.mock('@/modules/experience/store', () => ({
  useExperienceSourcesStore: {
    getState: () => ({ ownerId: io.ownerId }),
  },
}))

vi.mock('../../adapters/remote/save', () => ({ saveExperienceSource: io.save }))

beforeEach(() => {
  vi.clearAllMocks()
  io.ownerId = 'owner'
  vi.stubGlobal('fetch', io.fetch)
})

afterEach(() => vi.unstubAllGlobals())

it('末页被删空时一次返回总数，读取失败时不伪造空档案', async () => {
  const q = io.query

  q.single.mockResolvedValueOnce({ data: { items: [], total: 6 } })

  await expect(listArchivePage('owner', 10, 'files')).resolves.toEqual({
    items: [],
    total: 6,
    hasMore: false,
  })

  expect(q.rpc).toHaveBeenCalledExactlyOnceWith('list_experience_sources', {
    p_query: 'owner',
    p_kind: 'files',
    p_offset: 10,
  })

  q.single.mockResolvedValueOnce({ data: null, error: {} })

  await expect(listArchivePage('owner', 10, 'paste')).rejects.toThrow(
    '暂时无法读取',
  )
})

const upload = () => ({
  target: 'create' as const,
  operationId: 'op',
  name: '经历',
})

it('粘贴文本先提取再按当前用户保存', async () => {
  const original = { ...upload(), text: '参与开发' }

  io.save.mockResolvedValueOnce({ id: 'source' })

  await expect(persistExperienceUpload(original)).resolves.toEqual({
    id: 'source',
  })

  expect(io.save).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      extracted: expect.objectContaining({ text: original.text }),
    }),
  )

  expect(io.save.mock.calls[0][0]).not.toHaveProperty('text')
})

it('未登录不上传也不保存', async () => {
  io.ownerId = null

  await expect(
    persistExperienceUpload({ ...upload(), text: '参与开发' }),
  ).rejects.toThrow('请先登录')

  expect(io.save).not.toHaveBeenCalled()
})

it('文件超限时不进入保存阶段', async () => {
  const file = new File(['x'], 'test.pdf')

  Object.defineProperty(file, 'size', { value: 10 * 1024 * 1024 + 1 })

  await expect(persistExperienceUpload({ ...upload(), file })).rejects.toThrow(
    '超过 10 MB',
  )

  expect(io.save).not.toHaveBeenCalled()
})

it('页面读取拒绝未保存的版本和内容类型不符的响应，不透明图片允许 JPEG 降级', async () => {
  await expect(readOfficePage({ page: 1 })).rejects.toThrow('已保存的资料版本')
  expect(io.fetch).not.toHaveBeenCalled()

  io.query.auth.getSession.mockResolvedValue({
    data: { session: { access_token: 'test' } },
  })

  io.fetch.mockResolvedValueOnce(
    new Response('unavailable', {
      headers: { 'x-file-view-label': 'page', 'x-file-view-page-count': '1' },
    }),
  )

  await expect(
    readOfficePage({ page: 1, sourceId: 's', versionId: 'v' }),
  ).rejects.toThrow('页面渲染服务暂时不可用')

  const toDataURL = vi
    .fn()
    .mockReturnValueOnce('x'.repeat(500000))
    .mockReturnValueOnce('jpeg')

  expect(encodeView({ toDataURL } as unknown as HTMLCanvasElement, false)).toBe(
    'jpeg',
  )

  expect(toDataURL).toHaveBeenLastCalledWith('image/jpeg', 0.83)
})
