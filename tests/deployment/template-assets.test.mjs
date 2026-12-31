import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { syncTemplateAssets } from '../../scripts/templates/sync-template-assets.mjs'

const bytes = Buffer.from('fixture')
const hash = createHash('sha256').update(bytes).digest('hex')
const asset = { hash, mime: 'image/png', size: bytes.length, uploaded: false }
const fixture = { content_base64: bytes.toString('base64') }

test('旧版模板的装饰图按哈希复制一次，回读公开地址核对原件', async (t) => {
  const upload = t.mock.fn()
  const api = 'https://invalid.example'
  const query = t.mock.fn()

  query.mock.mockImplementationOnce(() => [asset])
  query.mock.mockImplementationOnce(() => [fixture], 1)
  query.mock.mockImplementation(() => [{ ...asset, uploaded: true }])

  const read = t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(bytes, { headers: { 'content-type': asset.mime } }),
  )

  await syncTemplateAssets({ query, api, upload })
  await syncTemplateAssets({ query, api, upload })

  const sql = query.mock.calls[0].arguments[0]

  assert.match(sql, /published_at is not null/i)
  assert.doesNotMatch(sql, /\blisted\b/i)
  assert.equal(upload.mock.callCount(), 1)
  assert.equal(read.mock.callCount(), 2)

  assert.deepEqual(upload.mock.calls[0].arguments, [
    'resume-template-previews/' + hash,
    asset.mime,
    bytes,
  ])

  assert.equal(
    read.mock.calls[0].arguments[0],
    api + '/storage/v1/object/public/resume-template-previews/' + hash,
  )
})

test('拒绝损坏的原图，公开地址内容不一致时停止升级', async (t) => {
  const upload = t.mock.fn()

  const query = (sql) =>
    sql.startsWith('select content_base64') ? [fixture] : [asset]

  const api = 'https://invalid.example'
  const options = { query, api, upload }

  await assert.rejects(
    syncTemplateAssets({
      ...options,
      query: (sql) =>
        sql.startsWith('select content_base64')
          ? [{ content_base64: 'YWJj' }]
          : [asset],
    }),
    /原图/,
  )

  assert.equal(upload.mock.callCount(), 0)

  t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response('changed', { headers: { 'content-type': asset.mime } }),
  )

  await assert.rejects(syncTemplateAssets(options), /回读/)

  // 上传已经成功，重试仍须回读，不得把已存在的损坏对象当作成功。
  await assert.rejects(
    syncTemplateAssets({
      ...options,
      query: () => [{ ...asset, uploaded: true }],
    }),
    /回读/,
  )

  assert.equal(upload.mock.callCount(), 1)
})
