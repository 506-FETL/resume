import { startDiagnostics, record } from './lib/diagnostics'
import { StrictMode } from 'react'
import { preload } from 'react-dom'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { authSession } from '@/components/auth-session/load'
import { dashboardShell } from '@/components/layout/load-dashboard-shell'
import { hasAuthCallback } from '@/lib/auth/recovery-callback'
import { WORKSPACE_PATH } from '@/lib/workspace-path'
import { describeRoute } from '@/routes/policy'
import { selectWorkspaceVisit, preloadPage } from '@/routes/visit'

startDiagnostics()

const container = document.getElementById('root')!
const { pathname, search, hash } = window.location
const route = describeRoute(pathname, search, hasAuthCallback)
const { isPublicHome } = route

// 旧邮件回到根路径时，保留 SDK 尚未消费的验证码或令牌。
if (pathname === '/' && hasAuthCallback) {
  container.replaceChildren()

  document.head
    .querySelectorAll(
      'link[rel="canonical"], meta[property^="og:"], meta[name="description"], meta[name="twitter:card"], script[type="application/ld+json"]',
    )
    .forEach((tag) => tag.remove())

  const robots = document.createElement('meta')

  robots.name = 'robots'
  robots.content = 'noindex'
  document.head.append(robots)

  window.history.replaceState(
    window.history.state,
    '',
    `${WORKSPACE_PATH}${search}${hash}`,
  )
}

// 先发起认证，避免外壳先挂载后访客还要等待身份骨架退出。界面不等待认证结果。
if (!isPublicHome) authSession.load().catch(() => {})

if (route.startSession) {
  import('./components/auth-session/subscription')
    .then(({ startAuthSession }) => startAuthSession())
    .catch(() => {})
}

const loadWorkspaceApp = () => import('./workspace-app')
const earlyWorkspaceApp = route.earlyWorkspace ? loadWorkspaceApp() : undefined

if (route.startSession)
  selectWorkspaceVisit(route, window.history.state?.key ?? 'default')

if (!isPublicHome && !route.isShareView) dashboardShell.load().catch(() => {})

preloadPage(route)

async function loadPage() {
  if (isPublicHome) {
    // 预渲染首页已带完整样式和字体提示。开发服务器的空壳才需自行加载。
    if (!container.hasChildNodes()) {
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

      await import('./home/homepage.css')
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
  (page) => {
    const app = <StrictMode>{page}</StrictMode>

    if (isPublicHome && container.hasChildNodes()) {
      hydrateRoot(container, app)
    } else {
      createRoot(container).render(app)
    }
  },
  () => {
    record('startup', 'failed')

    if (isPublicHome && container.hasChildNodes()) {
      document.documentElement.classList.remove('js')

      return
    }

    createRoot(container).render(
      <p role='alert'>页面未能加载，请刷新后重试。</p>,
    )
  },
)
