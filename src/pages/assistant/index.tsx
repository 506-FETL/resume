import { motion } from 'motion/react'
import { DURATION, EASE } from '@/lib/motion'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { useExperienceHandoff } from './hooks/composer/use-experience-handoff'
import AssistantCanvas from './components/assistant-canvas'
import ChatHeader from './components/chat-header'
import Composer from './components/composer'
import ConversationSearch from './components/conversation-search'
import MessageList from './components/message-list'
import SourceViewer from './components/source-viewer'
import { useAssistantBootstrap } from './hooks/use-assistant-bootstrap'
import { useAssistantLayout } from './hooks/use-assistant-layout'
import { useAssistantNavigation } from './hooks/use-assistant-navigation'
import { useWriteConfirmBridge } from './hooks/use-write-confirm-bridge'
import { lazy, Suspense, useState } from 'react'
import useAssistantStore from './store'
import useUserStore from '@/store/user'
import { useFeatureGuidesStore } from '@/store/feature-guides'
import { ErrorBoundary } from 'react-error-boundary'

const AssistantGuide = lazy(
  () => import('@/features/feature-guides/assistant-guide'),
)

export default function Assistant() {
  const owner = useUserStore((state) => state.currentUser?.id)

  return owner ? <AssistantWorkspace key={owner} owner={owner} /> : null
}

function AssistantWorkspace({ owner }: { owner: string }) {
  const reduceMotion = useReducedMotion()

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
      <div data-assistant-chat className='flex min-h-0 min-w-0 flex-1 flex-col'>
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
                : 'shrink-0 bg-background py-3'
            }
          >
            {empty && (
              <h2 className='mb-5 text-center text-xl font-semibold tracking-tight sm:mb-7 sm:text-2xl'>
                想改哪段经历？
              </h2>
            )}
            <Composer />
          </motion.div>
        </div>
      </div>
      <AssistantCanvas />
      <ConversationSearch />
      <SourceViewer />
      {showGuide && hasPreview && (
        <ErrorBoundary fallback={null}>
          <Suspense fallback={null}>
            <AssistantGuide />
          </Suspense>
        </ErrorBoundary>
      )}
    </div>
  )
}
