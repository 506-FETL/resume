import { useShallow } from 'zustand/react/shallow'
import AnimatedContent from '@/components/motion/animated-content'
import { Button } from '@/components/ui/button'
import { AssistantMessagesSkeleton } from '@/app/page-skeletons/assistant'
import useAssistantStore from '@/modules/assistant/store'
import { LoadedMessages } from './transcript'

export default function MessageList() {
  const snapshot = useAssistantStore(
    useShallow((state) => ({
      initializing: state.initializing,
      bootstrapError: state.bootstrapError,
      loadingMessages: state.loadingMessages,
      pendingConversationId: state.pendingConversationId,
      messages: state.messages,
      streaming: state.streaming,
      activeConversationId: state.activeConversationId,
      streamingParts: state.streamingParts,
      pendingConfirm: state.pendingConfirm,
      conversationViewVersion: state.conversationViewVersion,
      targetMessageId: state.targetMessageId,
      setTargetMessageId: state.setTargetMessageId,
      hasMoreMessages: state.hasMoreMessages,
      loadingOlder: state.loadingOlder,
      olderMessagesError: state.olderMessagesError,
      historicalMatch: state.historicalMatch,
    })),
  )

  const {
    initializing,
    bootstrapError,
    loadingMessages,
    pendingConversationId,
    activeConversationId,
    messages,
    streaming,
    conversationViewVersion,
  } = snapshot

  const viewState =
    initializing ||
    (loadingMessages &&
      (!activeConversationId || pendingConversationId !== activeConversationId))
      ? 'loading'
      : bootstrapError && !bootstrapError.preserveView
        ? 'error'
        : messages.length === 0 && !streaming
          ? 'empty'
          : 'ready'

  return (
    <div className='flex h-full min-h-0 flex-col'>
      <AnimatedContent
        animationKey={bootstrapError?.preserveView ? 'refresh-error' : 'none'}
      >
        {bootstrapError?.preserveView && (
          <div
            role='alert'
            className='flex items-center justify-between gap-3 border-b px-4 py-2 text-sm text-muted-foreground'
          >
            <span>对话更新失败，当前内容已保留。</span>
            <Button
              variant='ghost'
              size='sm'
              onClick={() =>
                useAssistantStore.setState((state) => ({
                  bootstrapAttempt: state.bootstrapAttempt + 1,
                }))
              }
            >
              重试
            </Button>
          </div>
        )}
      </AnimatedContent>
      <AnimatedContent animationKey={viewState} className='min-h-0 flex-1'>
        {viewState === 'loading' ? (
          <AssistantMessagesSkeleton />
        ) : viewState === 'error' ? (
          <div className='flex h-full flex-col items-center justify-center gap-3 p-6 text-center'>
            <p role='alert' className='text-sm text-muted-foreground'>
              对话暂时未能加载，请重试。
            </p>
            <Button
              variant='outline'
              onClick={() =>
                useAssistantStore.setState((state) => ({
                  bootstrapAttempt: state.bootstrapAttempt + 1,
                }))
              }
            >
              重新加载
            </Button>
          </div>
        ) : viewState === 'empty' ? null : (
          <LoadedMessages key={conversationViewVersion} snapshot={snapshot} />
        )}
      </AnimatedContent>
    </div>
  )
}
