import { preloadComponent } from '@/lib/loading/preload-component'

// 预热和首次触摸共用分包。此处不能静态引用抽屉、菜单或渲染器。
export const mobileNavigation = preloadComponent(() => import('./index'))
