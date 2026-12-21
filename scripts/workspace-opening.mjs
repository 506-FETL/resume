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

  // 热连接下，单独代理列表的收益可能被函数冷启动抵消。
  const mode =
    process.env.WORKSPACE_START ??
    (process.env.VERCEL === '1' ? 'refresh' : '0')

  return [
    mode === 'refresh' || mode === '1'
      ? `<meta name="workspace-start" content="${mode}">`
      : '',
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
const css = readFileSync(
  new URL('./workspace-opening.css', import.meta.url),
  'utf8',
)

export const workspaceOpening = `<div id="workspace-opening" role="status" aria-label="正在加载工作台">
<style>${css}</style>
<div>工作台</div>
<section><h1>最近简历</h1><article aria-hidden="true"></article></section>
</div>`
