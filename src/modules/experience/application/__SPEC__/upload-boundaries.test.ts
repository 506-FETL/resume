import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { listArchivePage } from '../../adapters/remote/list-page'
import { persistExperienceUpload } from '@/modules/experience/flows/upload/persist'
import { readOfficePage } from '../../adapters/file-view/office'
import { encodeView } from '../../adapters/file-view/canvas'

const io = vi.hoisted(() => {
  const chain = () => vi.fn().mockReturnThis()

  return {
    query: {
      from: chain(),
      select: chain(),
      eq: chain(),
      neq: chain(),
      is: chain(),
      order: chain(),
      range: chain(),
      limit: chain(),
      retry: chain(),
      overrideTypes: vi.fn(),
      auth: { getSession: vi.fn() },
    },
    save: vi.fn(),
    unsubscribe: vi.fn(),
    subscribe: vi.fn(),
    fetch: vi.fn(),
  }
})

vi.mock('@/lib/transport/supabase/client', () => ({ default: io.query }))

vi.mock('@/modules/experience/flows/sources', () => ({
  useExperienceSourcesStore: {
    getState: () => ({ generation: 1, ownerId: 'owner' }),
    subscribe: io.subscribe,
  },
}))

vi.mock('../../adapters/remote/save', () => ({ saveExperienceSource: io.save }))

beforeEach(() => {
  vi.clearAllMocks()
  io.subscribe.mockReturnValue(io.unsubscribe)
  vi.stubGlobal('fetch', io.fetch)
})

afterEach(() => vi.unstubAllGlobals())

it('末页被删空后只补读总数，补读失败时不伪造空档案', async () => {
  const q = io.query

  q.overrideTypes.mockResolvedValue({ error: { code: 'PGRST103' } })
  q.retry.mockReturnValueOnce(q).mockResolvedValueOnce({ count: 6 })

  await expect(listArchivePage('owner', 10, 'files')).resolves.toEqual({
    items: [],
    total: 6,
    hasMore: false,
  })

  expect(q.neq).toHaveBeenCalledWith('kind', 'paste')
  expect(q.range).toHaveBeenLastCalledWith(0, 0)
  expect(q.limit).toHaveBeenCalledWith(0)

  q.retry
    .mockReturnValueOnce(q)
    .mockResolvedValueOnce({ count: null, error: {} })

  await expect(listArchivePage('owner', 10, 'paste')).rejects.toThrow(
    '暂时无法读取',
  )
})

const upload = () => ({
  target: 'create' as const,
  mode: 'submit' as const,
  operationId: 'op',
  name: '经历',
  controller: new AbortController(),
  onExtracted: vi.fn(),
  onSaving: vi.fn(),
})

it('粘贴文本先提取再保存，账号变化中断在途解析并解除订阅', async () => {
  const original = { ...upload(), text: '参与开发' }

  io.save.mockResolvedValueOnce({ id: 'source' })

  await expect(persistExperienceUpload(original)).resolves.toEqual({
    id: 'source',
  })

  expect(original.onExtracted).toHaveBeenCalledWith(
    expect.objectContaining({ text: original.text }),
  )

  expect(original.onExtracted).toHaveBeenCalledBefore(original.onSaving)

  const next = { ...upload(), text: '参与开发' }
  const pending = persistExperienceUpload(next)

  io.subscribe.mock.calls[1][0]({ generation: 2 })
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  expect(next.onSaving).not.toHaveBeenCalled()
  expect(io.save).toHaveBeenCalledOnce()
  expect(io.unsubscribe).toHaveBeenCalledTimes(2)
})

it('文件超限时不进入保存阶段', async () => {
  const file = new File(['x'], 'test.pdf')

  Object.defineProperty(file, 'size', { value: 10 * 1024 * 1024 + 1 })

  await expect(persistExperienceUpload({ ...upload(), file })).rejects.toThrow(
    '超过 10 MB',
  )

  expect(io.save).not.toHaveBeenCalled()
  expect(io.unsubscribe).toHaveBeenCalledOnce()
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
