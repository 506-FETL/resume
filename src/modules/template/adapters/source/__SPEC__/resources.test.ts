import { it, vi, expect, onTestFinished } from 'vitest'
import { createRemoteTemplateSource } from '../transport/remote'
import { createTemplateTransport } from '../transport/transport'

it('模板名、单模板和目录分页独立读取，缺失的精确版本不回退', async () => {
  const transport = vi.fn().mockResolvedValue([])
  const source = createRemoteTemplateSource(transport)

  transport.mockResolvedValueOnce([{ name: '标准' }])
  expect(await source.getTemplateName('basic')).toBe('标准')
  expect(await source.getTemplateCatalogEntry('default')).toBeNull()

  expect(transport).toHaveBeenLastCalledWith(
    'official_resume_template_catalog',
    expect.objectContaining({ template_id: 'eq.default', limit: '1' }),
  )

  expect(await source.listTemplatePage()).toEqual({
    items: [],
    nextOffset: null,
  })

  await expect(
    source.getTemplateVersion({ templateId: 'basic', templateVersion: 2 }),
  ).rejects.toThrow('指定资源')

  await expect(
    source.getExample({ exampleId: 'basic', version: 3 }),
  ).rejects.toThrow('指定资源')
})

it.each([
  { dev: true, origin: 'http://localhost:5173', cache: 'no-store' },
  { dev: true, origin: 'http://dev.test:5173', cache: 'no-store' },
  { dev: false, origin: 'http://localhost:5174', cache: 'no-store' },
  { dev: false, origin: 'http://127.0.0.1:4173', cache: 'no-store' },
  { dev: false, origin: 'https://app.test', cache: 'force-cache' },
])(
  '在 $origin 读取精确版本使用 $cache，目录可刷新',
  async ({ dev, origin, cache }) => {
    vi.stubEnv('DEV', dev)
    vi.stubGlobal('location', new URL(origin))

    onTestFinished(() => {
      vi.unstubAllGlobals()
      vi.unstubAllEnvs()
    })

    const fetcher = vi.fn(async () => Response.json([]))

    const transport = createTemplateTransport(
      'https://template.test',
      'test',
      fetcher,
    )

    await transport('official_resume_template_versions')
    await transport('official_resume_example_versions')
    await transport('official_resume_template_catalog')

    for (const call of [1, 2])
      expect(fetcher).toHaveBeenNthCalledWith(
        call,
        expect.any(URL),
        expect.objectContaining({ cache, credentials: 'omit' }),
      )

    expect(fetcher).toHaveBeenNthCalledWith(
      3,
      expect.any(URL),
      expect.objectContaining({ cache: 'default' }),
    )
  },
)

it('官方定义只读正文，仍拒绝错误版本与不支持的渲染协议', async () => {
  const {
    templates: [template],
  } = await import('../../../../../../scripts/self-host/templates')

  const transport = vi
    .fn()
    .mockResolvedValueOnce([
      { content: JSON.stringify({ ...template, renderContract: 'unknown' }) },
    ])
    .mockResolvedValueOnce([
      { content: JSON.stringify({ ...template, version: 0 }) },
    ])
    .mockResolvedValue([{ content: JSON.stringify(template) }])

  const source = createRemoteTemplateSource(transport)

  const ref = {
    templateId: template.templateId,
    templateVersion: template.version,
  }

  await expect(source.getTemplateVersion(ref)).rejects.toThrow('不受支持')

  await expect(source.getTemplateVersion(ref)).rejects.toThrow(
    '版本与请求不一致',
  )

  const binding = { ...ref, source: 'official' }

  expect(await source.getTemplateVersion(binding)).toEqual(template)

  expect(transport.mock.lastCall![1]).toEqual({
    select: 'content',
    template_id: 'eq.' + ref.templateId,
    version: 'eq.' + ref.templateVersion,
    limit: '1',
  })
})
