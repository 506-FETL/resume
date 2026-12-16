import { resolve } from 'node:path'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { build } from 'vite'

// 公开工具只有一个轻量入口，独立构建以免跟随工作台的依赖分包。
async function buildTools() {
  const { output } = await build({
    configFile: false,
    build: {
      emptyOutDir: false,
      copyPublicDir: false,
      rollupOptions: {
        input: { 'public-tools': 'src/guides/tools/client.ts' },
      },
    },
  })

  return '/' + output.find((file) => file.isEntry).fileName
}

export async function renderPublicPages(site) {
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
    guides: renderGuides(site.href, await buildTools()),
  }
}
