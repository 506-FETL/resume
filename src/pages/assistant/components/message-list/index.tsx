import { useConversationMessages } from '../../hooks/conversation/conversation-reads'
import { loadAssistantHistory } from '../../hooks/use-assistant-bootstrap'
import { useShallow } from 'zustand/react/shallow'
import AnimatedContent from '@/components/motion/animated-content'
import { Button } from '@/components/ui/button'
import { AssistantMessagesSkeleton } from '@/app/page-skeletons/assistant'
import useAssistantStore from '@/modules/assistant/store'
import { LoadedMessages } from './transcript'

export default function MessageList() {
  const view = useAssistantStore(
    useShallow((state) => ({
      bootstrapError: state.bootstrapError,
      pendingConversationId: state.pendingConversationId,
      streaming: state.streaming,
      activeConversationId: state.activeConversationId,
      streamingParts: state.streamingParts,
      pendingConfirm: state.pendingConfirm,
      targetMessageId: state.targetMessageId,
      setTargetMessageId: state.setTargetMessageId,
      historicalMatch: state.historicalMatch,
    })),
  )

  const {
    data,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    fetchNextPage,
  } = useConversationMessages()

  const snapshot = {
    ...view,
    messages: data?.messages ?? [],
    hasMoreMessages: hasNextPage,
    loadingOlder: isFetchingNextPage,
    olderMessagesError: isFetchNextPageError,
    loadOlderMessages: fetchNextPage,
  }

  const {
    bootstrapError,
    pendingConversationId,
    activeConversationId,
    messages,
    streaming,
  } = snapshot

  const viewState =
    pendingConversationId !== null &&
    pendingConversationId !== activeConversationId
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
            <Button variant='ghost' size='sm' onClick={loadAssistantHistory}>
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
            <Button variant='outline' onClick={loadAssistantHistory}>
              重新加载
            </Button>
          </div>
        ) : viewState === 'empty' ? null : (
          <LoadedMessages key={activeConversationId} snapshot={snapshot} />
        )}
      </AnimatedContent>
    </div>
  )
}
