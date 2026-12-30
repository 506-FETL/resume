import { AnimatePresence, motion } from 'motion/react'
import { DURATION, EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { useExperienceHandoff } from './hooks/composer/use-experience-handoff'
import AssistantCanvas from './components/assistant-canvas'
import ChatHeader from './components/chat-header'
import Composer from './components/composer'
import ConversationSearch from './components/conversation-search'
import MessageList from './components/message-list'
import SourceViewer from './components/source-viewer'
import Snowfall from './components/winter-scene/snowfall'
import { useAssistantBootstrap } from './hooks/use-assistant-bootstrap'
import { useAssistantLayout } from './hooks/use-assistant-layout'
import { useAssistantNavigation } from './hooks/use-assistant-navigation'
import { useWinterScene } from './hooks/use-winter-scene'
import { useWriteConfirmBridge } from './hooks/use-write-confirm-bridge'
import { lazy, Suspense, useState } from 'react'
import useAssistantStore from '@/modules/assistant/store'
import useUserStore from '@/modules/identity/store'
import { useFeatureGuidesStore } from '@/store/feature-guides'
import { ErrorBoundary } from 'react-error-boundary'

const AssistantGuide = lazy(() => import('@/modules/assistant/flows/guide'))

export default function Assistant() {
  const owner = useUserStore((state) => state.currentUser?.id)

  return owner ? <AssistantWorkspace key={owner} owner={owner} /> : null
}

function AssistantWorkspace({ owner }: { owner: string }) {
  const reduceMotion = useReducedMotion()
  const { active: winter } = useWinterScene()

  const empty = useAssistantStore(
    (s) =>
      !s.initializing &&
      !s.loadingMessages &&
      !s.bootstrapError &&
      !s.streaming &&
      !s.messages.length,
  )

  const hasPreview = useAssistantStore(
    (s) => Boolean(s.previewResumeId) && s.messages.length > 0,
  )

  const [showGuide] = useState(
    () =>
      !useFeatureGuidesStore
        .getState()
        .dismissed[owner]?.includes('assistant-quote'),
  )

  const [canvas, setCanvas] = useState<HTMLElement | null>(null)

  const rootRef = useAssistantLayout()

  useExperienceHandoff()
  useWriteConfirmBridge()
  useAssistantBootstrap()
  useAssistantNavigation(true)

  return (
    <div
      ref={rootRef}
      className='flex h-full min-h-0 w-full overflow-hidden bg-background'
    >
      <div
        data-assistant-chat
        className='relative isolate flex min-h-0 min-w-0 flex-1 flex-col'
      >
        <AnimatePresence initial={false}>
          {winter && <Snowfall key='snowfall' />}
        </AnimatePresence>
        <ChatHeader />
        <div className='flex min-h-0 flex-1 flex-col overflow-y-auto'>
          {!empty && (
            <div className='min-h-0 flex-1 overflow-hidden'>
              <MessageList />
            </div>
          )}
          <motion.div
            layout={reduceMotion ? false : 'position'}
            transition={{
              duration: reduceMotion ? 0 : DURATION.base,
              ease: EASE.out,
            }}
            className={
              empty
                ? 'my-auto w-full shrink-0 py-5 sm:pb-[10vh]'
                : 'shrink-0 py-3'
            }
          >
            {empty && (
              <h2
                className={cn(
                  'text-center text-xl font-semibold tracking-tight transition-[margin] sm:text-2xl',
                  // 宠物所在的一行已留出间距。
                  winter ? 'mb-0' : 'mb-5 sm:mb-7',
                )}
              >
                想改哪段经历？
              </h2>
            )}
            <Composer />
          </motion.div>
        </div>
      </div>
      <AssistantCanvas ref={showGuide ? setCanvas : undefined} />
      <ConversationSearch />
      <SourceViewer />
      {showGuide && hasPreview && (
        <ErrorBoundary fallback={null}>
          <Suspense fallback={null}>
            <AssistantGuide canvas={canvas} />
          </Suspense>
        </ErrorBoundary>
      )}
    </div>
  )
}
