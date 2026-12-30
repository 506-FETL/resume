import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { basename, dirname, join } from 'node:path'
import { promisify } from 'node:util'
import type { Plugin } from 'vite'

const require = createRequire(import.meta.url)

const sans = require.resolve('@fontsource-variable/noto-sans-sc/wght.css')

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
    apply: 'build',
    configResolved(config) {
      root = config.root
    },
    async load(id) {
      const [path, query] = id.split('?')

      // ?url 交给 Vite 生成独立资源路径，只替换样式表的实际内容。
      if (!path.endsWith('.css') || new URLSearchParams(query).has('url'))
        return
      if (path !== sans && dirname(path) !== join(root, 'src/styles/fonts'))
        return

      const sheet = path === sans ? 'sans' : basename(path, '.css')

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
