import { useConversationMessages } from '../../hooks/conversation/conversation-reads'
import { Layers } from 'lucide-react'
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from '@/components/ui/hover-card'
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

  return (
    <HoverCard>
      <HoverCardTrigger asChild>
        <InputGroupButton
          aria-label={`上下文占用，${current ? '本次调用' : '上次调用'}，${indicator}`}
          className='gap-1 text-xs text-muted-foreground'
        >
          <Layers className='size-4' />
          {indicator}
        </InputGroupButton>
      </HoverCardTrigger>
      <HoverCardContent className='w-fit text-sm' side='top'>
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
      </HoverCardContent>
    </HoverCard>
  )
}
