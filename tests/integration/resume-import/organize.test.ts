// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest'
import { organizeResumeText } from '@/modules/experience/flows/organize'
import { mappingSource } from '@/modules/import/domain/__SPEC__/mapping-source'

const { getSession } = vi.hoisted(() => ({
  getSession: vi.fn(async () => ({
    data: { session: { user: { id: 'alice' }, access_token: 'fixture' } },
  })),
}))

vi.mock('@/modules/model/adapters/connections', () => ({
  connectionHeaders: async () => ({}),
}))

vi.mock('@/lib/transport/supabase/client', () => ({
  default: { auth: { getSession } },
}))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

function organize(text: string, signal = new AbortController().signal) {
  return organizeResumeText(text, {
    allowOnline: true,
    ownerId: 'alice',
    signal,
    onStage: vi.fn(),
  })
}

test('在线识别只补原文中可定位的空字段，保留已明确填写的姓名', async () => {
  const text = '姓名：林晓\n曾用名：林南\n杭州\n研究助理\n公开报告'
  const { mapping, span } = mappingSource(text)

  mapping.basics = {
    name: span(1, '林南'),
    city: span(2, '杭州'),
    jobTitle: span(3, '研究助理'),
  }

  mapping.sections.push({ section: 'self_evaluation', start: 4, end: 4 })

  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ version: 1, mapping })),
  )

  const { content, unassignedText, warnings } = await organize(text)

  expect(content.basics.name).toBe('林晓')

  expect(content.job_intent).toMatchObject({
    intentionalCity: '杭州',
    jobIntent: '研究助理',
  })

  expect(content.self_evaluation.content).toBe('<p>公开报告</p>')
  expect(unassignedText).toContain('林南')
  expect(warnings).toEqual([])
})

test('读取会话期间切换用户、超长文本和空白稿都不会发送原文', async () => {
  const request = vi.fn()

  vi.stubGlobal('fetch', request)

  getSession.mockResolvedValueOnce({
    data: { session: { user: { id: 'bob' }, access_token: 'fixture' } },
  })

  expect((await organize('姓名：林晓')).content.basics.name).toBe('林晓')

  expect((await organize('资料\n'.repeat(401))).warnings.join('')).toContain(
    '内容较长',
  )

  await organize(' \n ')
  expect(getSession).toHaveBeenCalledOnce()
  expect(request).not.toHaveBeenCalled()
})

test.each([
  {
    payload: { version: 1, mapping: { basics: { name: '自造姓名' } } },
    message: '暂时不可用',
  },
  { payload: { error: 'unknown' }, message: '暂时不可用' },
  {
    payload: {
      error: 'connection_error',
      message: 'AI 服务已变更，请刷新后重试。',
    },
    message: 'AI 服务已变更，请刷新后重试。已保留本机填充结果。',
  },
])(
  '无效的模型结果保留本机数据并提示 $message',
  async ({ payload, message }) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json(payload)),
    )

    const result = await organize('姓名：林晓')

    expect(result.content.basics.name).toBe('林晓')
    expect(result.warnings.join('')).toContain(message)
  },
)

test('请求失败允许本机继续编辑，主动取消则向调用方传递取消原因', async () => {
  const controller = new AbortController()

  const request = vi
    .fn()
    .mockRejectedValueOnce(new Error('断网'))
    .mockImplementationOnce(async () => {
      controller.abort()

      return Response.json({ version: 1 })
    })

  vi.stubGlobal('fetch', request)

  const local = await organize('姓名：林晓')

  expect(local.content.basics.name).toBe('林晓')
  expect(local.warnings.join('')).toContain('未完成')

  await expect(organize('姓名：林晓', controller.signal)).rejects.toMatchObject(
    { name: 'AbortError' },
  )
})
