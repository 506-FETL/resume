import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, mkdirSync, existsSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { create } from 'fontkit'
import fontverter from 'fontverter'
import subsetFont from 'subset-font'

const require = createRequire(import.meta.url)
const hash = (data) => createHash('sha256').update(data).digest('hex')
const root = resolve(import.meta.dirname, '../..')
const sans = require.resolve('@fontsource-variable/noto-sans-sc/wght.css')
const noto = readFileSync(sans, 'utf8')

const version = hash(
  Buffer.concat([
    readFileSync(import.meta.filename),
    readFileSync(join(root, 'pnpm-lock.yaml')),
  ]),
).slice(0, 16)

export const directory = join(root, 'node_modules/.cache/resume-fonts', version)

const assets = join(directory, 'files')

const sheets = new Map([
  ['Noto Sans SC Variable', 'sans'],
  ['Noto Serif SC Variable', 'noto-serif'],
  ['IBM Plex Sans SC', 'ibm-plex'],
  ['LXGW WenKai', 'lxgw-wenkai'],
  ['ZCOOL XiaoWei', 'zcool-xiaowei'],
])

const faces = new Map()
const files = new Map()

function points(range) {
  return range.split(',').flatMap((token) => {
    const [first, last = first] = token
      .trim()
      .slice(2)
      .split('-')
      .map((v) => parseInt(v, 16))

    return Array.from({ length: last - first + 1 }, (_, i) => first + i)
  })
}

function ranges(codes) {
  const result = []
  const sorted = [...codes].sort((a, b) => a - b)

  for (let i = 0; i < sorted.length; i++) {
    const start = sorted[i]

    while (sorted[i + 1] === sorted[i] + 1) i++

    result.push(
      'U+' +
        start.toString(16) +
        (sorted[i] === start ? '' : '-' + sorted[i].toString(16)),
    )
  }

  return result.join(',')
}

function emit(family, weight, data, codes) {
  if (!codes.length) return

  const digest = hash(data)

  const file =
    family.toLowerCase().replaceAll(' ', '-') +
    '-' +
    digest.slice(0, 24) +
    '.woff2'

  files.set(file, { digest, bytes: data.length })
  writeFileSync(join(assets, file), data)

  const sheet = sheets.get(family)

  assert(sheet, '未指定字体样式表 ' + family)

  const css = faces.get(sheet) ?? []

  css.push(
    `@font-face{font-family:"${family}";font-weight:${weight};font-style:normal;font-display:swap;src:url(./files/${file}) format("woff2");unicode-range:${ranges(codes)}}`,
  )

  faces.set(sheet, css)
}

const blocks = (css) =>
  [...css.matchAll(/@font-face\s*\{([^}]+)\}/g)].map(([, body]) => ({
    path: body.match(/url\(["']?([^"')]+\.woff2)/)?.[1],
    weight: body.match(/font-weight:\s*([^;]+)/)?.[1],
    range: body.match(/unicode-range:\s*([^;]+)/)?.[1],
  }))

async function notoFaces(sheet, family) {
  for (const { path, weight, range } of blocks(readFileSync(sheet, 'utf8'))) {
    const bytes = readFileSync(resolve(dirname(sheet), path))
    const codes = points(range)

    if (!/noto-sans-sc-11\d-/.test(path)) {
      emit(family, weight, bytes, codes)
      continue
    }

    // 保留标点与假名之间的字距，常用汉字按原有的 40 字分段。
    const other = [],
      kana = [],
      han = []

    for (const code of codes) {
      if (
        (code >= 0x3000 && code <= 0x30ff) ||
        (code >= 0xff01 && code <= 0xff60)
      )
        kana.push(code)
      else if (code >= 0x4e00 && code <= 0x9fff) han.push(code)
      else other.push(code)
    }

    const groups = [other]

    if (kana.length > 40) groups.push(kana)
    else other.push(...kana)

    for (let i = 0; i < han.length; i += 40) groups.push(han.slice(i, i + 40))

    for (const group of groups.filter((g) => g.length)) {
      const data = await subsetFont(bytes, String.fromCodePoint(...group), {
        targetFormat: 'woff2',
      })

      emit(family, weight, data, group)
    }
  }
}

function mapped(font) {
  return font.characterSet.filter((code) => font.hasGlyphForCodePoint(code))
}

function checkWidth(source, part, codes) {
  for (const code of codes) {
    assert(part.hasGlyphForCodePoint(code), '缺少字形 ' + code)

    assert.equal(
      part.glyphForCodePoint(code).advanceWidth,
      source.glyphForCodePoint(code).advanceWidth,
      '字宽变化 ' + code,
    )
  }
}

function plex() {
  const sheet =
    require.resolve('@ibm/plex-sans-sc/css/ibm-plex-sans-sc-all.css')

  const parts = blocks(readFileSync(sheet, 'utf8')).reverse()

  for (const weight of ['400', '600', '700']) {
    const family = 'IBM Plex Sans SC'

    const regular = parts.find(
      (face) => face.weight === weight && face.path.includes('/complete/'),
    )

    const source = create(readFileSync(resolve(dirname(sheet), regular.path)))
    const remaining = new Set(mapped(source))

    for (const face of parts.filter(
      (f) => f.weight === weight && f.range && f.path.includes('/split/'),
    )) {
      const bytes = readFileSync(resolve(dirname(sheet), face.path))
      const font = create(bytes)

      const codes = points(face.range).filter(
        (code) => font.hasGlyphForCodePoint(code) && remaining.delete(code),
      )

      checkWidth(source, font, codes)
      emit(family, weight, bytes, codes)
    }

    assert.equal(remaining.size, 0, 'IBM 字形范围不完整')
  }
}

// 思源黑体的分片将常见汉字集中在末段。未收录的异体字和扩展区沿原 cmap 继续分组。
const frequency = blocks(noto)
  .reverse()
  .flatMap((f) => points(f.range))
  .filter((n) => n >= 0x4e00 && n <= 0x9fff)

async function subset(family, weight, path) {
  const bytes = await fontverter.convert(
    readFileSync(require.resolve(path)),
    'truetype',
  )

  const source = create(bytes)
  const remaining = new Set(mapped(source))
  const groups = []

  const add = (codes, size) => {
    for (let i = 0; i < codes.length; i += size)
      groups.push(codes.slice(i, i + size))
  }

  const common = frequency.filter((code) => remaining.delete(code))

  add(common.slice(0, 3500), 100)
  add(common.slice(3500), 160)

  // 拉丁字母、标点、假名同组。扩展区也按完整 Unicode 码位分片。
  const western = [...remaining].filter(
    (code) => code < 0x250 || (code >= 0x2000 && code < 0x2070),
  )

  for (const code of western) remaining.delete(code)
  add(western, western.length || 1)
  add([...remaining], 160)

  for (const group of groups) {
    const data = await subsetFont(bytes, String.fromCodePoint(...group), {
      targetFormat: 'woff2',
    })

    checkWidth(source, create(data), group)
    emit(family, weight, data, group)
  }

  process.stdout.write(family + ' ' + weight + ' ' + groups.length + ' 片\n')
}

export async function buildFonts() {
  const manifest = join(directory, 'manifest.json')

  if (existsSync(manifest)) return JSON.parse(readFileSync(manifest, 'utf8'))

  mkdirSync(assets, { recursive: true })
  await notoFaces(sans, 'Noto Sans SC Variable')

  await notoFaces(
    require.resolve('@fontsource-variable/noto-serif-sc/wght.css'),
    'Noto Serif SC Variable',
  )

  plex()

  for (const weight of [500, 700])
    await subset(
      'LXGW WenKai',
      weight,
      `@fontsource/lxgw-wenkai/files/lxgw-wenkai-latin-${weight}-normal.woff2`,
    )

  await subset(
    'ZCOOL XiaoWei',
    400,
    '@fontsource/zcool-xiaowei/files/zcool-xiaowei-chinese-simplified-400-normal.woff2',
  )

  for (const [sheet, css] of faces)
    writeFileSync(join(directory, sheet + '.css'), css.join('\n'))

  const result = {
    release: hash(JSON.stringify([...files])).slice(0, 24),
    files: Object.fromEntries(files),
  }

  writeFileSync(manifest, JSON.stringify(result))

  return result
}

if (import.meta.main) {
  const result = await buildFonts()

  if (process.argv.includes('--directory'))
    process.stdout.write(directory + '\n')
  else
    process.stdout.write(
      result.release + ' ' + Object.keys(result.files).length + ' 个文件\n',
    )
}
