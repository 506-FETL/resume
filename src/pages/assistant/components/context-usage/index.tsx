import { useConversationMessages } from '../../hooks/conversation/conversation-reads'
import { Layers } from 'lucide-react'
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from '@/components/ui/hover-card'
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from '@/components/ui/popover'
import { InputGroupButton } from '@/components/ui/input-group'
import { MODEL_CONTEXT_LIMITS } from '@/modules/assistant/application/agent/context/context-budget'
import useAssistantStore from '@/modules/assistant/store'

export default function ContextUsage() {
  const current = useAssistantStore(
    (state) =>
      state.streaming &&
      state.streamingParts.find((part) => part.type === 'context-usage'),
  )

  const messages = useConversationMessages().data?.messages

  const previous = messages
    ?.slice()
    .reverse()
    .find((message) => message.role === 'assistant')
    ?.parts.find((part) => part.type === 'context-usage')

  const switching = useAssistantStore(
    (state) =>
      !!state.pendingConversationId &&
      state.pendingConversationId !== state.activeConversationId,
  )

  const usage = current || previous

  if (!usage || switching) return null

  const { inputTokens, outputTokens, reasoningTokens, estimated } = usage
  const total = inputTokens + (outputTokens ?? reasoningTokens ?? 0)
  const prefix = estimated ? '约 ' : outputTokens == null ? '≥ ' : ''

  const indicator =
    prefix +
    Math.round((total / MODEL_CONTEXT_LIMITS.taskContextTokens) * 100) +
    '%'

  const touch =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(any-pointer: coarse)').matches

  const trigger = (
    <InputGroupButton
      aria-label={`上下文占用，${current ? '本次调用' : '上次调用'}，${indicator}`}
      className='gap-1 text-xs text-muted-foreground'
    >
      <Layers className='size-4' />
      {indicator}
    </InputGroupButton>
  )

  const details = (
    <>
      <p>
        {current ? '本次调用' : '上次调用'} · {prefix}
        {total.toLocaleString()} /{' '}
        {MODEL_CONTEXT_LIMITS.taskContextTokens.toLocaleString()} tokens
      </p>
      <p>
        输入 {inputTokens.toLocaleString()}
        {outputTokens != null && ` · 输出 ${outputTokens.toLocaleString()}`}
        {reasoningTokens != null &&
          `（含推理 ${reasoningTokens.toLocaleString()}）`}
      </p>
    </>
  )

  if (touch)
    return (
      <Popover>
        <PopoverTrigger asChild>{trigger}</PopoverTrigger>
        <PopoverContent
          aria-label='上下文占用明细'
          className='w-fit text-sm'
          side='top'
          // 只读内容不接管焦点，避免 WebKit 再次点按时先失焦关闭又被点击打开。
          onOpenAutoFocus={(event) => event.preventDefault()}
        >
          {details}
        </PopoverContent>
      </Popover>
    )

  return (
    <HoverCard>
      <HoverCardTrigger asChild>{trigger}</HoverCardTrigger>
      <HoverCardContent className='w-fit text-sm' side='top'>
        {details}
      </HoverCardContent>
    </HoverCard>
  )
}
