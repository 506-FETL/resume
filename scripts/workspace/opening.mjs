import { writeFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { loadEnv } from 'vite'

// 工作台只在这段 HTML 里提前建连。匿名跨域连接可供 Supabase 的 fetch 复用。
export function workspaceHints() {
  const { VITE_SUPABASE_URL } = loadEnv(
    'production',
    process.cwd(),
    'VITE_SUPABASE_URL',
  )

  const origin = VITE_SUPABASE_URL && new URL(VITE_SUPABASE_URL).origin

  return [
    origin ? `<link rel="preconnect" crossorigin href="${origin}">` : '',
    `<script>
      try {
        if (localStorage.getItem('sidebarOpen') === 'false')
          document.documentElement.style.setProperty('--opening-sidebar', '3rem')
      } catch {}
      document.querySelector('script[type=module]').onerror = () => {
        const root = document.getElementById('root')
        const message = document.createElement('p')
        const retry = document.createElement('button')
        message.role = 'alert'
        message.textContent = '页面未能加载。'
        retry.textContent = '刷新重试'
        retry.onclick = () => location.reload()
        message.append(retry)
        root.replaceChildren(message)
      }
    </script>`,
  ].join('\n')
}

export function workspaceDataFiles(manifest, sessionFiles) {
  const data = Object.values(manifest).find(({ file }) =>
    file.startsWith('assets/dashboard-data-'),
  )

  if (!data) throw new Error('找不到工作台数据模块')

  const deps = data.imports
    .map((key) => manifest[key])
    .filter((dep) => !dep.isEntry && !sessionFiles.includes(dep.file))

  return [data, ...deps].map(({ file }) => file)
}

// 主样式和渲染器都可能尚未到达。这里只提供无身份、无交互的首帧。
const css = readFileSync(new URL('./opening.css', import.meta.url), 'utf8')

const workspaceOpening = `<div id="workspace-opening" role="status" aria-label="正在加载工作台">
<style>${css}</style>
<div>工作台</div>
<section><h1>最近简历</h1><article aria-hidden="true"></article></section>
</div>`

export async function buildWorkspacePages(app, hints, styles, mobileShell) {
  for (const path of ['workspace', 'resume']) {
    // 工作台的界面模块在入口执行后并行获取，不占用首批数据预载。
    const preloadLibrary =
      path === 'resume'
        ? `
        if (window.matchMedia('(max-width: 767px)').matches) {
          for (const file of ${JSON.stringify(mobileShell)}) {
            const link = document.createElement('link')
            link.rel = 'modulepreload'
            link.crossOrigin = ''
            link.href = '/' + file
            document.head.append(link)
          }
        }`
        : ''

    const head =
      hints(path) +
      `<script>
      (() => {
        ${preloadLibrary}
        const sheet = document.createElement('link')
        sheet.rel = 'stylesheet'
        sheet.id = 'opening-style'
        sheet.crossOrigin = ''
        sheet.onload = () => sheet.removeAttribute('id')
        sheet.onerror = () => sheet.remove()
        sheet.href = '/${styles}'
        document.head.append(sheet)
      })()
    </script>`

    const body =
      path === 'workspace'
        ? workspaceOpening
        : workspaceOpening
            .replaceAll('workspace-opening', 'library-opening')
            .replaceAll('工作台', '简历库')
            .replace('最近简历', '我的简历')

    await writeFile(
      'dist/' + path + '.html',
      app
        .replace(
          '<div id="root"></div>',
          () => '<div id="root">' + body + '</div>',
        )
        .replace('</head>', head + '</head>'),
    )
  }
}
