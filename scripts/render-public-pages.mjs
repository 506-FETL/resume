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
        input: {
          'public-tools': 'src/guides/tools/client.ts',
          'sample-search': 'src/guides/search.ts',
          'writing-preview': 'src/guides/writing-preview.ts',
          'revision-demo': 'src/guides/revision-demo.ts',
          'template-viewer': 'src/guides/template-viewer.ts',
        },
      },
    },
  })

  return Object.fromEntries(
    output
      .filter((file) => file.isEntry)
      .map((file) => [file.name, '/' + file.fileName]),
  )
}

export async function renderPublicPages(site, manifest) {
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

  const { Home, renderGuides } =
    await import('../node_modules/.vite/home-ssr/home.mjs')

  return {
    body: renderToString(createElement(Home)),
    guides: renderGuides(site.href, await buildClients(), manifest),
  }
}
