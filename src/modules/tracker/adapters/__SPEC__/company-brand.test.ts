import { afterEach, expect, it, vi } from 'vitest'
import { knownDomain, parseDomain } from '../../domain/process/company-brand'
import { companyImage, searchBrands } from '../../public/company-brand'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it('已知公司使用官网，手动关联和移除优先于别名', () => {
  vi.stubEnv('VITE_BRANDFETCH_CLIENT_ID', 'demo')
  expect(knownDomain(' 迈瑞 ')).toBe('mindray.com')
  expect(knownDomain('GitHub')).toBe('github.com')
  expect(knownDomain('腾讯的供应商')).toBeUndefined()

  expect(companyImage('腾讯')).toBe(
    'https://cdn.brandfetch.io/domain/tencent.com/w/128/h/128/fallback/404/icon.png?c=demo',
  )

  expect(companyImage('腾讯', 'domain:example.org')).toContain(
    '/domain/example.org/',
  )

  expect(companyImage('腾讯', 'none')).toBeNull()

  expect(companyImage('腾讯', 'https://example.org/own.png')).toBe(
    'https://example.org/own.png',
  )

  expect(companyImage('腾讯', 'data:image/webp;base64,UklGRiI=')).toBe(
    'data:image/webp;base64,UklGRiI=',
  )

  expect(companyImage('未知公司')).toBeNull()
})

it('只接受官网域名，拒绝招聘链接与追踪参数', () => {
  expect(parseDomain(' https://Example.org/ ')).toBe('example.org')

  for (const value of [
    'jobs.example.org/list?token=abc',
    '//bad.test',
    'a@b.org',
    'https://test.com:4000',
    'ab..cd',
    'bad-.com',
    'bad.com#1',
  ]) {
    expect(parseDomain(value)).toBeNull()
    expect(companyImage('腾讯', 'domain:' + value)).toBeNull()
  }
})

it('缺少公开 ID 仍可创建职位，不访问外部服务', async () => {
  vi.stubEnv('VITE_BRANDFETCH_CLIENT_ID', '')

  const api = vi.fn()

  vi.stubGlobal('fetch', api)
  expect(companyImage('腾讯')).toBeNull()
  expect(await searchBrands('Notion', new AbortController().signal)).toEqual([])
  expect(api).not.toHaveBeenCalled()
})

it('搜索只传公司查询词与公开标识，按域名去重并保留品牌候选图', async () => {
  vi.stubEnv('VITE_BRANDFETCH_CLIENT_ID', 'demo')

  const icon = 'https://cdn.brandfetch.io/brand/icon.webp?c=demo'

  const api = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json([
        { name: '测试', domain: 'test.org', icon },
        { name: '测试二', domain: 'TEST.ORG' },
        { name: '坏数据', domain: 'test.com/a' },
        { name: '同名', domain: 'other.org', icon: 'https://example.org/icon' },
        null,
      ]),
    )
    .mockResolvedValueOnce(new Response(null, { status: 429 }))

  vi.stubGlobal('fetch', api)

  const signal = new AbortController().signal
  const result = await searchBrands(' A&B ', signal)

  expect(api).toHaveBeenCalledWith(
    'https://api.brandfetch.io/v2/search/A%26B?c=demo',
    { credentials: 'omit', signal, referrerPolicy: 'origin' },
  )

  expect(result).toEqual([
    { name: '测试', domain: 'test.org', icon },
    { name: '同名', domain: 'other.org', icon: null },
  ])

  await expect(searchBrands('Notion', signal)).rejects.toThrow(
    '暂时无法搜索公司标志',
  )
})
