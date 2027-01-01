import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createServer, loadEnv } from 'vite'
import { format } from 'prettier'
import { changes, templateResources } from './promotion.mjs'
import { preview, readCatalog } from './public-catalog.mjs'
import { verifiedImage } from './sync-template-card-previews.mjs'

const file = 'scripts/templates/catalog.json'
const env = loadEnv('development', process.cwd())
const ids = [...new Set(process.argv.slice(2))]

assert(ids.length, '请指定已验收的模板 ID')
assert(env.VITE_SUPABASE_URL === preview, '只从 resume-preview 准备模板')

const data = await readCatalog(preview, env.VITE_SUPABASE_PUBLISHABLE_KEY, ids)
const pins = JSON.parse(readFileSync(file, 'utf8'))
const resources = ids.map((id) => templateResources(data, id))

const next = {
  ...pins,
  ...Object.fromEntries(resources.map((r) => [r.entry.template_id, r.pin])),
}

const selected = changes(pins, next)

// 与应用共用模板、目录和示例的读取校验。
const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { '@': resolve('src') } },
})

try {
  const { readPublishedDefinition } = await vite.ssrLoadModule(
    '/src/modules/template/domain/definition-schema.ts',
  )

  const path = '/src/modules/template/adapters/source/resources/'

  const { catalogItemSchema } = await vite.ssrLoadModule(
    path + 'resource-schema.ts',
  )

  const { exampleSchema } = await vite.ssrLoadModule(path + 'example-schema.ts')

  for (const { entry, definition, examples, assets, cards } of resources) {
    const { metadata, template_id: id, current_version: version } = entry

    catalogItemSchema.parse(metadata)

    readPublishedDefinition(definition, {
      templateId: id,
      templateVersion: version,
    })

    for (const example of examples)
      exampleSchema.parse(JSON.parse(example.content))

    if (!selected.includes(id)) continue

    for (const image of [...assets, ...cards]) {
      await verifiedImage(preview, {
        hash: image.content_hash ?? image.card_hash,
        mimeType: image.mime_type ?? 'image/webp',
        byteLength: image.byte_size,
        width: image.width,
        height: image.height,
      })
    }
  }
} finally {
  await vite.close()
}

if (selected.length) {
  const sorted = Object.fromEntries(
    Object.keys(next)
      .sort()
      .map((id) => [id, next[id]]),
  )

  writeFileSync(
    file,
    await format(JSON.stringify(sorted), { parser: 'json', singleQuote: true }),
  )
}

process.stdout.write(
  `已核对 ${ids.length} 套，清单变更 ${selected.length} 套\n`,
)
