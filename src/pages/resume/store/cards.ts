import { backgroundFailure } from '@/lib/diagnostics'
import { libraryMenu } from '../components/resume-card/card-actions/menu'
import { loadComponent } from '@/lib/loading/load-component'
import { preloadComponent } from '@/lib/loading/preload-component'

export const libraryCard = preloadComponent(
  loadComponent(() => import('../components/resume-card'), 'default'),
)

export function preloadCards() {
  // 先准备可点击的卡片。菜单分包可以在卡片到达后与预览并行。
  libraryCard
    .load()
    .then(() => libraryMenu.load())
    .catch(backgroundFailure.script)
}
