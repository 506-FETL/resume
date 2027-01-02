import { afterEach, describe, expect, it, vi } from 'vitest'
import { organizeResumeText } from '@/modules/experience/flows/organize'

const { getSession } = vi.hoisted(() => ({
  getSession: vi.fn(async () => ({
    data: { session: { user: { id: 'user' }, access_token: 'test' } },
  })),
}))

vi.mock('@/modules/model/adapters/connections', () => ({
  connectionHeaders: async () => ({}),
}))

vi.mock('@/lib/transport/supabase/client', () => ({
  default: { auth: { getSession } },
}))

const sample = '张三\r\nzhang@example.com'

describe('导入简历的识别范围', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it.each([
    { ownerId: 'user', allowOnline: false },
    { ownerId: null, allowOnline: true },
  ])('仅本机识别或游客不发出请求 %o', async (options) => {
    const request = vi.fn()

    vi.stubGlobal('fetch', request)

    const parsed = await organizeResumeText(sample, {
      ...options,
      signal: new AbortController().signal,
      onStage: vi.fn(),
    })

    expect(parsed.content.basics.email).toBe('zhang@example.com')
    expect(getSession).not.toHaveBeenCalled()
    expect(request).not.toHaveBeenCalled()
  })

  it('明确开启后只发送提取文字，识别失败保留本机结果', async () => {
    const request = vi.fn<
      (url: string, init: RequestInit) => Promise<Response>
    >(async () => Response.json({ error: 'rate_limited' }, { status: 429 }))

    vi.stubGlobal('fetch', request)

    const parsed = await organizeResumeText(sample, {
      ownerId: 'user',
      allowOnline: true,
      signal: new AbortController().signal,
      onStage: vi.fn(),
    })

    expect(request).toHaveBeenCalledOnce()

    expect(JSON.parse(String(request.mock.calls[0][1].body))).toEqual({
      text: '张三\nzhang@example.com',
    })

    expect(parsed.content.basics.email).toBe('zhang@example.com')
    expect(parsed.warnings.join('')).toContain('本机')
  })
})
