import { useEffect } from 'react'
import useResumeStore from '@/modules/resume/store/form'
import { useResumeReviewStore } from '../../review-store'
import { useTemplateSwitchStore } from '../../template-switch/store'

let activeSubscribers = 0

/** 只在选择模板或保留撤销记录时跟踪当前文档。 */
export function useTemplateSwitchSession() {
  const active = useTemplateSwitchStore(
    (state) => state.open || !!state.undoRecord,
  )

  useEffect(() => {
    if (!active) return

    activeSubscribers += 1

    const synchronize = () =>
      useTemplateSwitchStore.getState().synchronizeSession()

    synchronize()

    const unsubscribeForm = useResumeStore.subscribe((next, prev) => {
      if (
        next.templateBinding !== prev.templateBinding ||
        next.documentSessionId !== prev.documentSessionId ||
        next.isInitialized !== prev.isInitialized ||
        next.currentResumeId !== prev.currentResumeId ||
        next.mode !== prev.mode
      )
        synchronize()
    })

    const unsubscribeReview = useResumeReviewStore.subscribe(synchronize)

    return () => {
      unsubscribeForm()
      unsubscribeReview()
      activeSubscribers -= 1

      // StrictMode 会在同一任务里重新挂载，真正离开编辑器才销毁会话记录。
      queueMicrotask(() => {
        if (activeSubscribers === 0)
          useTemplateSwitchStore.setState({
            sessionKey: null,
            open: false,
            openedWith: null,
            selectedBinding: null,
            conflictBinding: null,
            undoRecord: null,
          })
      })
    }
  }, [active])
}
