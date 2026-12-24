import { createRequire } from 'node:module'
import { basename, dirname, join, relative } from 'node:path'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import type { Plugin } from 'vite'

const require = createRequire(import.meta.url)

const subsetFont: (
  input: Buffer,
  text: string,
  options: { targetFormat: 'woff2' },
) => Promise<Buffer> = require('subset-font')

const sheet = require.resolve('@fontsource-variable/noto-sans-sc/wght.css')
const fontRoot = dirname(sheet)

// 高频汉字按更小的范围提供。保留原有字重轴及西文内部的字距。
function splitRange(value: string) {
  const groups: string[][] = [[]]
  const kana: string[] = []

  for (const range of value.split(',')) {
    const [start, end = start] = range
      .trim()
      .slice(2)
      .split('-')
      .map((n) => parseInt(n, 16))

    for (let point = start; point <= end; point++) {
      // 假名与相邻的中日文标点共享字距表，拆开会改变「ト。」等组合的宽度。
      if (
        (point >= 0x3000 && point <= 0x30ff) ||
        (point >= 0xff01 && point <= 0xff60)
      ) {
        kana.push(String.fromCodePoint(point))
        continue
      }

      const ideograph = point >= 0x4e00 && point <= 0x9fff

      if (ideograph && (groups.length === 1 || groups.at(-1)!.length >= 40))
        groups.push([])

      const group = ideograph ? groups.at(-1)! : groups[0]

      group.push(String.fromCodePoint(point))
    }
  }

  // 小段中的标点仍与西文放在一起，避免把零宽字符单独做成空字体。
  if (kana.length > 40) groups.push(kana)
  else groups[0].push(...kana)

  return groups.filter((chars) => chars.length)
}

async function splitFace(face: string, dir: string) {
  const url = face.match(
    /url\((\.\/files\/noto-sans-sc-11\d-wght-normal\.woff2)\)/,
  )?.[1]

  const range = face.match(/unicode-range: ([^;]+)/)?.[1]

  if (!url || !range) return face

  const source = await readFile(join(fontRoot, url))
  const parts = splitRange(range)

  const faces = await Promise.all(
    parts.map(async (chars, i) => {
      const output = join(
        dir,
        basename(url).replace('.woff2', '-' + i + '.woff2'),
      )

      const data = await subsetFont(source, chars.join(''), {
        targetFormat: 'woff2',
      })

      await writeFile(output, data)

      const coverage = chars
        .map((c) => 'U+' + c.codePointAt(0)!.toString(16))
        .join(',')

      return face
        .replace(
          url,
          relative(fontRoot, output).replaceAll('\\', '/') + '?no-inline',
        )
        .replace(range, coverage)
    }),
  )

  return faces.join('\n')
}

export function resumeFonts(): Plugin {
  let directory: string

  return {
    name: 'resume-fonts',
    apply: 'build',
    enforce: 'pre',
    configResolved(config) {
      directory = join(config.cacheDir, 'resume-fonts')
    },
    async load(id) {
      if (id !== sheet) return

      await mkdir(directory, { recursive: true })

      this.emitFile({
        type: 'asset',
        fileName: 'assets/noto-sans-sc-license.txt',
        source: await readFile(join(fontRoot, 'LICENSE')),
      })

      const css = await readFile(sheet, 'utf8')

      const faces = await Promise.all(
        css
          .split(/(?=\/\* noto-sans-sc-)/)
          .map((face) => splitFace(face, directory)),
      )

      return faces.join('\n')
    },
  }
}
