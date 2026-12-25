import { clientEntries } from '../../src/guides/layout/client-entries.ts'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { build } from 'vite'

// 公开页的增强入口独立构建，无需下载工作台与 React。
async function buildClients() {
  const { output } = await build({
    configFile: false,
    build: {
      emptyOutDir: false,
      copyPublicDir: false,
      rollupOptions: {
        input: clientEntries,
      },
    },
  })

  return Object.fromEntries(
    output
      .filter((file) => file.isEntry)
      .map((file) => [file.name, '/' + file.fileName]),
  )
}

async function loadPublicEntries() {
  const outDir = 'node_modules/.vite/home-ssr'

  await build({
    configFile: false,
    resolve: { alias: { '@': resolve('src') } },
    esbuild: { jsx: 'automatic' },
    ssr: { noExternal: ['gsap', '@gsap/react'] },
    build: {
      ssr: 'src/guides/entries.ts',
      outDir,
      copyPublicDir: false,
      rollupOptions: { output: { entryFileNames: 'home.mjs' } },
    },
  })

  return import('../../node_modules/.vite/home-ssr/home.mjs')
}

// 巡检只需与正式构建同源的网址清单，无需构建编辑器和字体。
export async function sourcePublicUrls(site) {
  const { renderGuides } = await loadPublicEntries()
  const guides = renderGuides(site.href)

  return [site.href, ...guides.map(({ path }) => new URL(path, site).href)]
}

export async function renderPublicPages(site, manifest) {
  const { Home, renderGuides } = await loadPublicEntries()

  // 公开正文只需要几份小样式。保留开发时的层叠顺序，发布时随 HTML 一起到达。
  const css = new Map()

  function stylesheets(paths) {
    const rules = paths.map((path) => {
      if (!css.has(path)) css.set(path, readFileSync('public' + path, 'utf8'))

      return css.get(path)
    })

    return '<style>' + rules.join('\n') + '</style>'
  }

  return {
    body: renderToString(createElement(Home)),
    guides: renderGuides(
      site.href,
      await buildClients(),
      manifest,
      stylesheets,
    ),
  }
}
