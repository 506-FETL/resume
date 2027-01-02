import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { parse } from 'yaml'
import { releases } from '../../scripts/self-host/releases.ts'
import {
  preview,
  readCatalog,
  readImage,
} from '../../scripts/templates/public-catalog.mjs'
import {
  changes,
  describe,
  prepare,
  promote,
} from '../../scripts/templates/promotion.mjs'

const hash = (s) => createHash('sha256').update(s).digest('hex')

const item = (value) => {
  const content = JSON.stringify(value)

  return { content, content_hash: hash(content), version: value.version }
}

function fixture(version = 4) {
  const { metadata, definition, bytes } = structuredClone(releases[0])
  const { exampleId } = metadata.defaultExample

  metadata.currentVersion = version
  metadata.previews[0].templateVersion = version
  definition.version = version

  const catalog = {
    template_id: 'default',
    current_version: version,
    metadata,
    sort_order: 1,
    listed: true,
  }

  const source = {
    catalog: [catalog],
    versions: [{ template_id: 'default', ...item(definition) }],
    examples: [{ example_id: exampleId, ...item({ exampleId, version: 1 }) }],
    cards: [],
  }

  return {
    source,
    bytes: Buffer.from(bytes),
    pins: describe(source, ['default']),
  }
}

test('只发布选定模板，拒绝清单删除、降版和源内容漂移', () => {
  const old = fixture(3)
  const next = fixture()

  assert.deepEqual(changes(old.pins, next.pins), ['default'])
  assert.deepEqual(changes(next.pins, next.pins), [])
  assert.throws(() => changes(next.pins, {}), /删除/)
  assert.throws(() => changes(next.pins, old.pins), /降版/)
  next.source.catalog[0].metadata.name = '未审查改名'

  assert.throws(
    () => prepare(next.source, old.source, next.pins, old.pins),
    /预览/,
  )
})

test('同版本不同内容、示例变化、缩略图变化均不能越过审查', () => {
  const old = fixture()
  const next = fixture()
  const v = old.source.versions[0]

  v.content = JSON.stringify({ ...JSON.parse(v.content), tokens: {} })
  v.content_hash = hash(v.content)

  assert.throws(
    () => prepare(next.source, old.source, next.pins, {}),
    /冲突|基线/,
  )

  const e = next.source.examples[0]

  e.content += ' '
  assert.throws(() => describe(next.source, ['default']), /哈希/)
  e.content_hash = hash(e.content)
  assert.notDeepEqual(describe(next.source, ['default']), next.pins)

  const { source, pins } = fixture()

  source.cards.push({
    source_hash: source.catalog[0].metadata.previews[0].asset.hash,
    card_hash: hash('card'),
    width: 512,
    height: 724,
    byte_size: 4,
  })

  assert.notDeepEqual(describe(source, ['default']), pins)
})

test('缺失依赖就停止，未入选的模板不会被复制，重复发布没有写入', () => {
  const { source, pins } = fixture()
  const empty = { catalog: [], versions: [], examples: [], cards: [] }

  assert.equal(prepare(source, source, pins, {}).catalog.length, 0)
  source.catalog.push({ template_id: 'extra' })

  const pack = prepare(source, empty, pins, {})

  assert.deepEqual(
    pack.catalog.map((r) => r.template_id),
    ['default'],
  )

  assert.equal(pack.assets.length, 1)
  source.examples = []
  assert.throws(() => prepare(source, empty, pins, {}), /示例/)
})

test('正式库已有同号定义或示例但原文不同，上传前停止', () => {
  const old = fixture(3)
  const next = fixture()

  const conflict = {
    ...next.source.versions[0],
    content_hash: hash('different'),
  }

  old.source.versions.push(conflict)

  assert.throws(
    () => prepare(next.source, old.source, next.pins, old.pins),
    /冲突/,
  )

  old.source.versions.pop()

  const example = next.source.examples[0]

  example.content += ' '
  example.content_hash = hash(example.content)

  assert.throws(
    () =>
      prepare(
        next.source,
        old.source,
        describe(next.source, ['default']),
        old.pins,
      ),
    /冲突/,
  )
})

test('读取限定在四个公开资源入口，按实际返回的行数翻页', async (t) => {
  const tables = new Set()
  const apikey = 'sb_publishable_test'

  const get = t.mock.method(
    globalThis,
    'fetch',
    async (url, { headers, redirect }) => {
      assert.equal(url.origin, preview)
      assert.equal(headers.apikey, apikey)
      assert.equal(redirect, 'manual')
      tables.add(url.pathname)

      if (url.pathname.endsWith('template_catalog')) {
        assert.equal(url.searchParams.get('template_id'), 'in.(default)')

        const i = Number(url.searchParams.get('offset'))

        return Response.json([i], {
          status: 206,
          headers: { 'content-range': i + '-' + i + '/2' },
        })
      }

      return Response.json([], { headers: { 'content-range': '*/0' } })
    },
  )

  const data = await readCatalog(preview, apikey, ['default'])

  assert.deepEqual(data.catalog, [0, 1])

  assert.deepEqual([...tables].sort(), [
    '/rest/v1/official_resume_example_versions',
    '/rest/v1/official_resume_template_catalog',
    '/rest/v1/official_resume_template_versions',
    '/rest/v1/official_template_card_previews',
  ])

  get.mock.mockImplementation(async () => Response.json([]))
  await assert.rejects(readCatalog(preview, apikey, ['default']), /查询格式/)
})

test('只在明确缺图时准备上传，拒绝权限错误和异常响应', async (t) => {
  const get = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ statusCode: '404', error: 'not_found' }, { status: 400 }),
  )

  const read = () => readImage(preview, hash('image'), 'image/png')

  assert.equal(await read(), null)

  get.mock.mockImplementation(async () =>
    Response.json({ statusCode: '403' }, { status: 400 }),
  )

  await assert.rejects(read(), /读取失败/)
  get.mock.mockImplementation(async () => new Response(null, { status: 403 }))
  await assert.rejects(read(), /403/)
})

test('随代码审查的模板清单只记录正整数版本和内容摘要', () => {
  const catalog = JSON.parse(
    readFileSync('scripts/templates/catalog.json', 'utf8'),
  )

  assert.ok(Object.hasOwn(catalog, 'default'))
  assert.ok(changes({}, catalog).length > 0)

  for (const item of Object.values(catalog))
    assert.deepEqual(Object.keys(item).sort(), ['digest', 'version'])
})

test('先校验来源图片和目标回读，再提交并核实，失败后复用已上传文件', async () => {
  const old = fixture(3)
  const next = fixture()
  let current = old.source
  let stored = false
  let damaged = true

  const upload = async () => {
    assert.ok(!stored)
    stored = true
  }

  let writes = 0

  const options = {
    source: next.source,
    current: async () => current,
    pins: next.pins,
    base: old.pins,
    read: async (side) =>
      side === 'source'
        ? next.bytes
        : !stored
          ? null
          : damaged
            ? Buffer.from('bad')
            : next.bytes,
    upload,
    commit: async (pack) => {
      writes++
      assert.equal(pack.catalog[0].previous.current_version, 3)
      assert.equal(pack.assets[0].content_base64, next.bytes.toString('base64'))
      current = next.source
    },
  }

  await assert.rejects(promote(options), /回读/)
  assert.equal(writes, 0)
  damaged = false
  await promote(options)
  await promote(options)
  assert.equal(writes, 1)
})

test('发布流程只在数据库升级后、Edge 前使用模板来源配置', () => {
  const workflow = parse(
    readFileSync('.github/workflows/release-production.yml', 'utf8'),
  )

  const job = workflow.jobs['publish-production']

  const steps = job.steps.filter((s) =>
    s.run?.includes('scripts/deployment/supabase.mjs'),
  )

  assert.deepEqual(
    steps.map((s) => s.run.split(' ').at(-1)),
    ['database', 'templates', 'edge', 'verify'],
  )

  assert.equal(steps[1].if, steps[0].if)

  assert.match(
    steps[1].env.SUPABASE_PREVIEW_PUBLISHABLE_KEY,
    /PREVIEW_PUBLISHABLE_KEY/,
  )

  assert.ok(!steps[0].env.SUPABASE_PREVIEW_PUBLISHABLE_KEY)
})
