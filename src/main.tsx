import { dashboardShell } from '@/app/layout/workspace/load-dashboard-shell'
import { WORKSPACE_PATH } from '@/lib/workspace-path'
import {
  hasAuthCallback,
  recoveryCallback,
} from '@/modules/identity/adapters/callback'
import { authSession } from '@/modules/identity/flows/components/auth-session/load'
import { describeRoute } from '@/routes/policy'
import { preloadPage, selectWorkspaceVisit } from '@/routes/visit'
import { StrictMode } from 'react'
import { preload } from 'react-dom'
import { backgroundFailure, record, startDiagnostics } from './lib/diagnostics'

// 启动诊断
startDiagnostics()

// 渲染器下载时即可启动身份、数据和路由加载，避免所有页面等待 React DOM 解析。
const renderer = import('react-dom/client')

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

  const target = recoveryCallback.isRecovery
    ? '/reset-password'
    : WORKSPACE_PATH

  window.history.replaceState(
    window.history.state,
    '',
    `${target}${search}${hash}`,
  )
}

// 先发起认证，避免外壳先挂载后访客还要等待身份骨架退出。界面不等待认证结果。
if (!isPublicHome) authSession.load().catch(backgroundFailure.script)

if (route.startSession) {
  import('./modules/identity/flows/components/auth-session/subscription')
    .then(({ startAuthSession }) => startAuthSession())
    .catch(backgroundFailure.script)
}

const loadWorkspaceApp = () => import('./workspace-app')
const earlyWorkspaceApp = route.earlyWorkspace ? loadWorkspaceApp() : undefined

if (route.startSession) selectWorkspaceVisit(route)

async function loadPage() {
  if (isPublicHome) {
    // 预渲染首页已带完整样式和字体提示。开发服务器的空壳才需自行加载。
    if (!container.hasChildNodes()) {
      await Promise.all([renderer, import('./home/homepage.css')])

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
    }

    const { default: PublicHomepage } = await import('./home')

    return <PublicHomepage />
  }

  if (!route.isShareView) dashboardShell.load().catch(backgroundFailure.script)

  preloadPage(route)

  // Vite 会跳过已存在的样式链接。预先插入的样式也要等到可用或失败后再接管。
  const style = document.querySelector<HTMLLinkElement>('#opening-style')

  if (style && !style.sheet) {
    await new Promise<void>((resolve) => {
      const done = () => resolve()

      style.addEventListener('load', done, { once: true })
      style.addEventListener('error', done, { once: true })
    })
  }

  const { default: WorkspaceApp } = await (earlyWorkspaceApp ??
    loadWorkspaceApp())

  style?.removeAttribute('id')
  document.title = 'GResume'

  return <WorkspaceApp />
}

Promise.all([renderer, loadPage()]).then(
  ([{ createRoot, hydrateRoot }, page]) => {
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

    const alert = document.createElement('p')

    alert.setAttribute('role', 'alert')
    alert.textContent = '页面未能加载，请刷新后重试。'
    container.replaceChildren(alert)
  },
)
