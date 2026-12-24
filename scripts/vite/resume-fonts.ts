import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { Plugin } from 'vite'

const require = createRequire(import.meta.url)

const sheets = new Map([
  [require.resolve('@fontsource-variable/noto-sans-sc/wght.css'), 'sans'],
  [require.resolve('@fontsource-variable/noto-serif-sc/wght.css'), 'resume'],
])

async function prepare(root: string) {
  // 用独立 Node 进程生成，避免把字体解析器和 WASM 打进 Vite 配置。
  const { stdout } = await promisify(execFile)(
    process.execPath,
    ['scripts/fonts/build.mjs', '--directory'],
    { cwd: root },
  )

  const directory = stdout.trim().split('\n').at(-1)!

  const { release } = JSON.parse(
    await readFile(join(directory, 'manifest.json'), 'utf8'),
  )

  const base = process.env.RESUME_FONT_BASE_URL

  if (base) {
    const published = (
      await readFile(join(root, 'scripts/fonts/published.txt'), 'utf8')
    ).trim()

    if (release !== published)
      throw new Error('字体版本变化，请先上传并校验分片')
    if (!/^https:\/\/[^\s?#]+$/.test(base))
      throw new Error('字体资源地址必须使用 HTTPS')
  }

  return {
    directory,
    prefix: base ? base.replace(/\/$/, '') + '/' + release + '/' : null,
  }
}

export function resumeFonts(): Plugin {
  let fonts: ReturnType<typeof prepare>
  let root: string

  return {
    name: 'resume-fonts',
    enforce: 'pre',
    configResolved(config) {
      root = config.root
    },
    // 在首次请求编辑器前完成冷缓存构建，避免用户打开页面后等待字体切片。
    async configureServer() {
      fonts ??= prepare(root)
      await fonts
    },
    async load(id) {
      const sheet = sheets.get(id)

      if (!sheet) return

      fonts ??= prepare(root)

      const { directory, prefix } = await fonts
      const css = await readFile(join(directory, sheet + '.css'), 'utf8')

      const local =
        '/' + directory.slice(root.length + 1).replaceAll('\\', '/') + '/files/'

      return css.replace(
        /url\(\.\/files\/([^)]+)\)/g,
        (_, name) =>
          'url(' +
          (prefix ?? local) +
          name +
          (prefix ? '' : '?no-inline') +
          ')',
      )
    },
  }
}
