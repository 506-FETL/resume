import { BoardView, DesktopList, MobileList } from '../components/views'

export async function preloadTrackerView(mode: 'board' | 'list') {
  const mobile = window.matchMedia('(max-width: 767px)').matches

  await (
    mobile ? MobileList : mode === 'board' ? BoardView : DesktopList
  ).preload()
}
