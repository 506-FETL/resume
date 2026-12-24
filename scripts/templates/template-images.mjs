import { mkdir, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { chromium } from '@playwright/test'
import { loadEnv } from 'vite'
import { featured } from '../../src/guides/catalog/featured.ts'

const env = loadEnv('production', process.cwd())

async function read(table, params) {
  const url = new URL('/rest/v1/' + table, env.VITE_SUPABASE_URL)

  url.search = new URLSearchParams(params)

  const response = await fetch(url, {
    headers: { apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY },
    signal: AbortSignal.timeout(12000),
  })

  if (!response.ok) throw Error('HTTP ' + response.status)

  return response.json()
}

async function source(item) {
  const [row] = await read('official_resume_template_catalog', {
    select: 'metadata',
    listed: 'eq.true',
    template_id: 'eq.' + item.id,
  })

  const m = row?.metadata

  const preview = m?.previews.find(
    (p) =>
      p.templateId === item.id &&
      p.templateVersion === item.version &&
      p.example.exampleId === item.example &&
      p.example.version === 2,
  )

  if (
    !preview ||
    m.currentVersion !== item.version ||
    m.name !== item.label ||
    m.defaultExample.exampleId !== item.example ||
    m.defaultExample.version !== 2
  )
    throw Error('请复核模板和示例版本 ' + item.id)

  const { hash, byteLength, mimeType } = preview.asset

  if (
    !/^[a-f0-9]{64}$/.test(hash) ||
    mimeType !== 'image/png' ||
    byteLength > 524288
  )
    throw Error(item.id)

  const [asset] = await read('official_resume_assets', {
    select: 'content_base64',
    content_hash: 'eq.' + hash,
  })

  const bytes = Buffer.from(asset.content_base64, 'base64')

  if (
    bytes.length !== byteLength ||
    createHash('sha256').update(bytes).digest('hex') !== hash
  )
    throw Error('预览图校验失败 ' + item.id)

  return bytes.toString('base64')
}

const browser = await chromium.launch()

try {
  const page = await browser.newPage()
  const output = []

  for (const item of featured) {
    const images = await page.evaluate(
      async ({ png, label, layout }) => {
        const img = new globalThis.Image()

        img.src = 'data:image/png;base64,' + png
        await img.decode()

        if (img.width !== 794 || img.height !== 1123)
          throw Error('预览图尺寸变化')

        function encode(width, height, share = false) {
          const canvas = globalThis.document.createElement('canvas')

          canvas.width = width
          canvas.height = height

          const ctx = canvas.getContext('2d')

          ctx.imageSmoothingQuality = 'high'

          if (share) {
            ctx.fillStyle = '#244dc1'
            ctx.fillRect(0, 0, width, height)
            ctx.fillStyle = '#ffda66'
            ctx.font = 'bold 42px sans-serif'
            ctx.fillText('GResume', 72, 115)
            ctx.fillRect(72, 360, 120, 9)
            ctx.fillStyle = 'white'
            ctx.font = 'bold 80px sans-serif'
            ctx.fillText(label, 68, 318, 570)
            ctx.font = '38px sans-serif'
            ctx.fillText('简历模板  /  ' + layout, 72, 455)
            ctx.drawImage(img, 714, 34, 397, 561.5)
          } else ctx.drawImage(img, 0, 0, width, height)

          return canvas.toDataURL('image/webp', 0.94).split(',')[1]
        }

        return {
          '': encode(794, 1123),
          '-small': encode(396, 560),
          '-share': encode(1200, 630, true),
        }
      },
      { png: await source(item), label: item.label, layout: item.layout },
    )

    for (const [suffix, data] of Object.entries(images))
      output.push([
        'public' + item.image + suffix + '.webp',
        Buffer.from(data, 'base64'),
      ])
  }

  await mkdir('public/guides/previews', { recursive: true })
  await Promise.all(output.map(([path, data]) => writeFile(path, data)))
  process.stdout.write('已生成 WebP 图片 ' + output.length + '\n')
} finally {
  await browser.close()
}
