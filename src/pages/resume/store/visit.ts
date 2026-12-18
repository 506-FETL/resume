import useUserStore from '@/store/user'
import useResumeListStore from '@/store/resume-library'
import { preloadCards } from './cards'

export function openLibraryVisit() {
  function load() {
    const { authStatus } = useUserStore.getState()

    if (authStatus === 'unknown') return

    const library = useResumeListStore.getState()

    if (authStatus === 'authenticated' || library.libraryItems.length)
      preloadCards()

    library.refreshLibrary()
  }

  const unsubscribe = useUserStore.subscribe((state, previous) => {
    if (
      state.authStatus !== previous.authStatus ||
      state.currentUser?.id !== previous.currentUser?.id
    )
      load()
  })

  // 本地首次访问先等索引确认有条目，再下载卡片菜单和预览代码。
  const unsubscribeCards = useResumeListStore.subscribe((state, previous) => {
    if (state.libraryItems.length && !previous.libraryItems.length)
      preloadCards()
  })

  load()

  return () => {
    unsubscribeCards()
    unsubscribe()
    useResumeListStore.getState().cancelLibraryLoad()
  }
}
