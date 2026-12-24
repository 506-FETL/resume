import type { AiConversationSearchResult } from '@/modules/assistant/contracts/types'
import { Bot, MessageSquareText, UserRound } from 'lucide-react'
import { CommandItem } from '@/components/ui/command'
import {
  readableConversationTitle,
  readableMessageText,
} from '../../composer-references'
import { formatRelativeTime } from '@/utils/date'

interface SearchResultProps {
  result: AiConversationSearchResult
  query: string
  onSelect: () => void
}

function messageExcerpt(result: AiConversationSearchResult, query: string) {
  const raw = readableMessageText(result.excerpt)

  if (result.role !== 'assistant') return raw

  // 检索只返回一段原文，页面链接可能在右括号前截断。
  const text = raw
    .replace(
      /\[([^\]\n]+)\]\((?:https?:\/\/[^/\s)]+)?\/experience\?sourceId=[^\s)]*(?:\)|$)/gi,
      '$1',
    )
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')

  const term = query.toLocaleLowerCase()

  return raw.toLocaleLowerCase().includes(term) &&
    !text.toLocaleLowerCase().includes(term)
    ? raw
    : text
}

function HighlightedText({ text, query }: { text: string; query: string }) {
  const normalizedText = text.toLocaleLowerCase()
  const normalizedQuery = query.toLocaleLowerCase()
  const index = normalizedText.indexOf(normalizedQuery)

  if (index < 0 || !normalizedQuery) return text

  return (
    <>
      {text.slice(0, index)}
      <mark className='rounded-sm bg-primary/15 px-0.5 text-foreground'>
        {text.slice(index, index + query.length)}
      </mark>
      {text.slice(index + query.length)}
    </>
  )
}

export default function ConversationSearchResult({
  result,
  query,
  onSelect,
}: SearchResultProps) {
  const RoleIcon = result.role === 'user' ? UserRound : Bot
  const roleLabel = result.role === 'user' ? '你' : 'AI 助手'

  return (
    <CommandItem
      value={`${result.conversationId}:${result.messageId ?? 'title'}`}
      className='items-start gap-3 rounded-xl px-3 py-3'
      onSelect={onSelect}
    >
      <div className='mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground'>
        {result.matchType === 'title' ? <MessageSquareText /> : <RoleIcon />}
      </div>
      <div className='min-w-0 flex-1'>
        <div className='flex items-center gap-2'>
          <p className='truncate text-sm font-medium'>
            <HighlightedText
              text={readableConversationTitle(result.conversationTitle)}
              query={query}
            />
          </p>
          <span className='shrink-0 text-[10px] text-muted-foreground'>
            {formatRelativeTime(result.matchedAt)}
          </span>
        </div>
        <p className='mt-0.5 text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground'>
          {result.matchType === 'title' ? '会话标题' : roleLabel}
        </p>
        {result.matchType === 'message' && (
          <p className='mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground'>
            <HighlightedText
              text={messageExcerpt(result, query)}
              query={query}
            />
          </p>
        )}
      </div>
    </CommandItem>
  )
}
