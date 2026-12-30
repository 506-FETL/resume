import { FinishOpening } from '@/app/first-open/finish-opening'
import { dashboardShell } from '@/app/layout/workspace/load-dashboard-shell'
import { WORKSPACE_PATH } from '@/lib/workspace-path'
import { hasAuthCallback } from '@/modules/identity/adapters/callback'
import { authSession } from '@/modules/identity/flows/components/auth-session/load'
import { describeRoute } from '@/routes/policy'
import { preloadPage, selectWorkspaceVisit } from '@/routes/visit'
import type { prepareFirstResume } from '@/routes/workspace/first-resume'
import { StrictMode } from 'react'
import { preload } from 'react-dom'
import { prepareWorkspaceTransport } from './app/runtime/supabase'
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

  window.history.replaceState(
    window.history.state,
    '',
    `${WORKSPACE_PATH}${search}${hash}`,
  )
}

// 先发起认证，避免外壳先挂载后访客还要等待身份骨架退出。界面不等待认证结果。
if (!isPublicHome && !hasAuthCallback) prepareWorkspaceTransport()
if (!isPublicHome) authSession.load().catch(backgroundFailure.script)

if (route.startSession) {
  import('./modules/identity/flows/components/auth-session/subscription')
    .then(({ startAuthSession }) => startAuthSession())
    .catch(backgroundFailure.script)
}

const loadWorkspaceApp = () => import('./workspace-app')
const earlyWorkspaceApp = route.earlyWorkspace ? loadWorkspaceApp() : undefined

if (route.startSession)
  selectWorkspaceVisit(route, window.history.state?.key ?? 'default')

let opening: ReturnType<typeof prepareFirstResume>

const preparation =
  route.startSession &&
  !search &&
  !hash &&
  document.getElementById('first-resume')
    ? import('@/routes/workspace/first-resume').catch(backgroundFailure.script)
    : undefined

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

  const shell = !route.isShareView
    ? dashboardShell.load().catch(backgroundFailure.script)
    : undefined

  const page = preloadPage(route)

  // Vite 会跳过已存在的样式链接。预先插入的样式也要等到可用或失败后再接管。
  const style = document.querySelector<HTMLLinkElement>('#opening-style')

  if (style && !style.sheet) {
    await new Promise<void>((resolve) => {
      const done = () => resolve()

      style.addEventListener('load', done, { once: true })
      style.addEventListener('error', done, { once: true })
    })
  }

  // 如果渲染器先到，给本地读取一个短窗口，超时后按常规路径显示骨架。
  if (preparation) {
    const shellDeadline = renderer.then(
      () =>
        new Promise<undefined>((resolve) =>
          window.setTimeout(() => resolve(undefined), 120),
        ),
    )

    const starter = await Promise.race([preparation, shellDeadline])

    if (style?.sheet)
      opening = starter?.prepareFirstResume(container, route.path)

    if (opening) await Promise.race([opening.ready, shellDeadline])
  }

  const { default: WorkspaceApp } = await (earlyWorkspaceApp ??
    loadWorkspaceApp())

  if (
    opening?.visible ||
    container.querySelector('#workspace-opening article button')
  ) {
    const [layout, content] = await Promise.all([shell, page])

    if (!layout || !content) throw new Error('首屏资源加载失败')
  }

  style?.removeAttribute('id')
  document.title = 'GResume'

  return <WorkspaceApp />
}

Promise.all([renderer, loadPage()]).then(
  async ([{ createRoot, hydrateRoot }, page]) => {
    const app = <StrictMode>{page}</StrictMode>

    if (isPublicHome && container.hasChildNodes()) {
      hydrateRoot(container, app)
    } else {
      const pressed = opening?.pendingPress

      if (pressed) await pressed

      const root = createRoot(container)
      const resume = opening?.takeOver()

      root.render(
        <>
          {app}
          {resume && <FinishOpening resume={resume} />}
        </>,
      )
    }
  },
  () => {
    opening?.takeOver()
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
