import { loadComponent } from '@/lib/loading/load-component'
import useUserStore from '@/store/user'
import { preloadComponent } from '@/lib/loading/preload-component'

export const libraryCard = preloadComponent(
  loadComponent(
    () => import('../components/resume-card'),
    'default',
    'library-card',
  ),
)

export const libraryMenu = preloadComponent(
  loadComponent(
    () => import('../components/resume-card/card-actions/card-menu'),
    'default',
    'card-menu',
  ),
)

export function preloadCards() {
  // 先准备可点击的卡片。菜单分包可以在卡片到达后与预览并行。
  libraryCard
    .load()
    .then(() => libraryMenu.load())
    .catch(() => {})
}

// 已有账号时卡片可以与列表代码并行下载。访客等待本机索引，不提前下载。
export function prepareAccountCards() {
  const prepare = () => {
    if (useUserStore.getState().authStatus === 'authenticated')
      libraryCard.load().catch(() => {})
  }

  prepare()

  return useUserStore.subscribe(prepare)
}
