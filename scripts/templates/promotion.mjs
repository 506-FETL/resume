import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const validHash = /^[a-f0-9]{64}$/
const validId = /^[a-z0-9]+(-[a-z0-9]+)*$/

export function changes(base, pins) {
  for (const [id, old] of Object.entries(base)) {
    assert(Object.hasOwn(pins, id), '清单不能删除模板 ' + id)
    assert(pins[id].version >= old.version, '模板不能降版 ' + id)
  }

  const ids = Object.keys(pins)

  assert(ids.length, '模板清单为空')

  for (const id of ids) {
    const { version, digest } = pins[id]

    assert(
      id.length <= 80 &&
        validId.test(id) &&
        Number.isSafeInteger(version) &&
        version > 0 &&
        validHash.test(digest),
      '模板清单格式无效',
    )
  }

  return ids.filter((id) => !isDeepStrictEqual(base[id], pins[id]))
}

// JSONB 返回字段顺序不属于发布内容。定义和示例按数据库保存的原文校验。
function sorted(_, value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value

  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, value[key]]),
  )
}

function exact(rows, field, id, version) {
  const row = rows.find((r) => r[field] === id && r.version === version)

  assert(row, (field === 'example_id' ? '缺少示例 ' : '缺少模板 ') + id)
  assert(hash(row.content) === row.content_hash, '版本哈希不一致 ' + id)

  return row
}

export function templateResources(data, id) {
  const entry = data.catalog.find((c) => c.template_id === id && c.listed)

  assert(entry, '未上架模板 ' + id)

  const { current_version: version, metadata } = entry
  const row = exact(data.versions, 'template_id', id, version)
  const definition = JSON.parse(row.content)

  assert(
    definition.templateId === id &&
      definition.version === version &&
      definition.schemaVersion === 3 &&
      definition.renderContract === 'declarative-page@1',
    '模板定义无效 ' + id,
  )

  const examples = metadata.examples.map((e) =>
    exact(data.examples, 'example_id', e.exampleId, e.version),
  )

  const assets = metadata.previews.map(({ asset }) => ({
    content_hash: asset.hash,
    mime_type: asset.mimeType,
    byte_size: asset.byteLength,
    width: asset.width,
    height: asset.height,
  }))

  const cards = data.cards
    .filter((c) => assets.some((a) => a.content_hash === c.source_hash))
    .sort((a, b) => a.source_hash.localeCompare(b.source_hash))

  for (const a of definition.assets) {
    assets.push({
      content_hash: a.sha256,
      mime_type: a.mimeType,
      byte_size: a.bytes,
      width: a.width,
      height: a.height,
    })
  }

  const digest = hash(
    JSON.stringify(
      [entry, row.content_hash, examples.map((e) => e.content_hash), cards],
      sorted,
    ),
  )

  return {
    entry,
    row,
    definition,
    examples,
    assets,
    cards,
    pin: { version, digest },
  }
}

export function describe(data, ids) {
  return Object.fromEntries(
    ids.map((id) => [id, templateResources(data, id).pin]),
  )
}

export function prepare(source, target, pins, base) {
  const catalog = []
  const versions = []
  const examples = new Map()
  const assets = new Map()
  const cards = new Map()

  for (const [id, pin] of Object.entries(pins)) {
    const old = target.catalog.find((c) => c.template_id === id)
    const current = old && templateResources(target, id).pin

    if (isDeepStrictEqual(current, pin)) continue

    assert(isDeepStrictEqual(current, base[id]), '正式目录与发布基线冲突 ' + id)

    const next = templateResources(source, id)

    assert(isDeepStrictEqual(next.pin, pin), '预览内容与审查清单不一致 ' + id)
    catalog.push({ ...next.entry, previous: old })
    versions.push(next.row)

    for (const e of next.examples)
      examples.set(e.example_id + '@' + e.version, e)

    for (const a of next.assets) assets.set(a.content_hash, a)

    for (const c of next.cards) cards.set(c.source_hash, c)
  }

  for (const [rows, existing, field] of [
    [versions, target.versions, 'template_id'],
    [examples.values(), target.examples, 'example_id'],
  ]) {
    for (const row of rows) {
      const old = existing.find(
        (v) => v[field] === row[field] && v.version === row.version,
      )

      assert(
        !old || old.content_hash === row.content_hash,
        '已发布版本冲突 ' + row[field],
      )
    }
  }

  return {
    catalog,
    versions,
    examples: [...examples.values()],
    assets: [...assets.values()],
    cards: [...cards.values()],
  }
}

export async function promote({
  source,
  current,
  pins,
  base,
  read,
  upload,
  commit,
}) {
  const pack = prepare(source, await current(), pins, base)

  if (!pack.catalog.length) return

  async function copy(h, mime, size) {
    assert(
      validHash.test(h) &&
        ['image/png', 'image/jpeg', 'image/webp'].includes(mime) &&
        Number.isInteger(size) &&
        size > 0 &&
        size <= 524288,
      '素材元数据无效',
    )

    const bytes = await read('source', h, mime)

    assert(bytes?.length === size && hash(bytes) === h, '预览素材校验失败 ' + h)

    let stored = await read('target', h, mime)

    if (!stored) {
      await upload('resume-template-previews/' + h, mime, bytes)
      stored = await read('target', h, mime, true)
    }

    assert(
      stored?.length === size && hash(stored) === h,
      '正式素材回读失败 ' + h,
    )

    return bytes
  }

  for (const a of pack.assets) {
    const bytes = await copy(a.content_hash, a.mime_type, a.byte_size)

    a.content_base64 = bytes.toString('base64')
  }

  for (const c of pack.cards) await copy(c.card_hash, 'image/webp', c.byte_size)

  await commit(pack)

  const actual = describe(await current(), Object.keys(pins))

  assert(isDeepStrictEqual(actual, pins), '正式模板发布回读不一致')
}
