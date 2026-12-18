import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { build } from 'vite'

const opening = 'src/features/first-resume/opening.tsx'

export async function buildFirstResumePages(app, hints, styles, mobileShell) {
  const outDir = 'node_modules/.vite/first-resume'

  await build({
    configFile: false,
    resolve: { alias: { '@': resolve('src') } },
    esbuild: { jsx: 'automatic' },
    build: {
      ssr: opening,
      outDir,
      copyPublicDir: false,
      rollupOptions: { output: { entryFileNames: 'opening.mjs' } },
    },
  })

  const { FirstResumeOpening } =
    await import('../node_modules/.vite/first-resume/opening.mjs')

  for (const path of ['workspace', 'resume']) {
    const markup = renderToStaticMarkup(
      createElement(FirstResumeOpening, { library: path === 'resume' }),
    )

    // 提前应用正式样式，不阻塞入口脚本发起身份和列表请求。
    const head =
      hints(path) +
      `<script>
      (() => {
        if (window.matchMedia('(max-width: 767px)').matches) {
          for (const file of ${JSON.stringify(mobileShell)}) {
            const link = document.createElement('link')
            link.rel = 'modulepreload'
            link.crossOrigin = ''
            link.href = '/' + file
            document.head.append(link)
          }
        }
        const sheet = document.createElement('link')
        sheet.rel = 'stylesheet'
        sheet.id = 'opening-style'
        sheet.crossOrigin = ''
        sheet.onerror = () => sheet.remove()
        sheet.href = '/${styles}'
        document.head.append(sheet)
      })()
    </script>`

    const body = `<template id="first-resume">${markup}</template>`

    await writeFile(
      `dist/${path}.html`,
      app
        .replace('</head>', head + '</head>')
        .replace('</body>', () => body + '</body>'),
    )
  }
}
