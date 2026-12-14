import { startDiagnostics, record } from './lib/diagnostics'
import { StrictMode } from 'react'
import { preload } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { dashboardShell } from '@/components/layout/load-dashboard-shell'
import { hasAuthCallback } from '@/lib/auth/recovery-callback'
import { WORKSPACE_PATH } from '@/lib/workspace-path'
import { describeRoute } from '@/routes/policy'
import { selectWorkspaceVisit, preloadPage } from '@/routes/visit'

startDiagnostics()

const { pathname, search, hash } = window.location
const route = describeRoute(pathname, search, hasAuthCallback)
const { isPublicHome } = route

// 旧邮件回到根路径时，保留 SDK 尚未消费的验证码或令牌。
if (pathname === '/' && hasAuthCallback) {
  window.history.replaceState(
    window.history.state,
    '',
    `${WORKSPACE_PATH}${search}${hash}`,
  )
}

// 认证与界面并行加载；模块失败仍交给 App 的错误边界。
const loadWorkspaceApp = () => import('./workspace-app')
const earlyWorkspaceApp = route.earlyWorkspace ? loadWorkspaceApp() : undefined

if (route.startSession) {
  import('./components/auth-session/subscription')
    .then(({ startAuthSession }) => startAuthSession())
    .catch(() => {})

  selectWorkspaceVisit(route, window.history.state?.key ?? 'default')
} else if (!isPublicHome) {
  import('./components/auth-session').catch(() => {})
}

if (!isPublicHome && !route.isShareView) dashboardShell.load().catch(() => {})

preloadPage(route)

const root = createRoot(document.getElementById('root')!)

async function loadPage() {
  if (isPublicHome) {
    for (const font of [
      new URL('./home/assets/sketch-cjk.woff2', import.meta.url),
      new URL('./home/assets/sketch-latin.woff2', import.meta.url),
    ]) {
      preload(font.href, {
        as: 'font',
        type: 'font/woff2',
        crossOrigin: 'anonymous',
      })
    }

    const { default: PublicHomepage } = await import('./home')

    return <PublicHomepage />
  }

  const { default: WorkspaceApp } = await (earlyWorkspaceApp ??
    loadWorkspaceApp())

  document.title = 'GResume'

  return <WorkspaceApp />
}

loadPage().then(
  (page) => root.render(<StrictMode>{page}</StrictMode>),
  () => {
    record('startup', 'failed')
    root.render(<p role='alert'>页面未能加载，请刷新后重试。</p>)
  },
)
