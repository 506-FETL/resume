import { scheduleMobileNavigation } from './mobile-navigation'
import { normalizePath, paths } from '../policy'
import { preloadComponent } from '@/lib/loading/preload-component'

export const workspaceHomePage = preloadComponent(
  () => import('@/pages/index/components/workspace-page'),
)

let selected = false
let leave: (() => void) | undefined

export function isWorkspaceHome(pathname: string) {
  return normalizePath(pathname) === paths.home
}

export function selectWorkspaceData(selectedHome: boolean) {
  if (selectedHome === selected) return

  selected = selectedHome

  if (!selected) {
    leave?.()

    return
  }

  import('@/pages/index/store')
    .then(({ default: store }) => {
      if (!selected || !isWorkspaceHome(window.location.pathname)) return

      store.getState().openPage()

      let cancelIdle: (() => void) | undefined

      const stop = window.matchMedia('(max-width: 767px)').matches
        ? afterWorkspaceList((hasResumesOrUser) => {
            if (hasResumesOrUser) cancelIdle = scheduleMobileNavigation()
          }, 0)
        : undefined

      leave = () => {
        stop?.()
        cancelIdle?.()
        store.getState().leavePage()
      }
    })
    .catch(() => {
      // 页面本身也依赖此模块，由正常路由呈现分包错误和重试入口。
      selected = false
    })
}

export function afterWorkspaceList(
  onReady: (hasResumesOrUser: boolean) => void,
  delay = 500,
) {
  let cancelled = false
  let stop: (() => void) | undefined
  let timer: ReturnType<typeof setTimeout> | undefined

  import('@/pages/index/store')
    .then(({ default: store }) => {
      if (cancelled) return

      function ready() {
        const { accountId, cloud, local } = store.getState()

        if (
          (!cloud.hasLoaded && !cloud.error) ||
          (!local.hasLoaded && !local.error)
        )
          return

        stop?.()

        const hasResumesOrUser = !!accountId || local.items.length > 0

        timer = setTimeout(() => onReady(hasResumesOrUser), delay)
      }

      stop = store.subscribe(ready)
      ready()
    })
    .catch(() => {})

  return () => {
    cancelled = true
    stop?.()
    clearTimeout(timer)
  }
}
