import type { ConversationRemovalIntent } from '@/modules/assistant/contracts/history'
import { inspectConversationRemoval } from '@/modules/assistant/application/conversations-service'
import { toast } from 'sonner'
import { getErrorMessage } from '@/utils/error'
import { useConversationReadScope } from '../../hooks/conversation/conversation-reads'
import type { AiConversation } from '@/modules/assistant/contracts/types'
import { Check, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { useDelayedBusy } from '@/hooks/timing/use-delayed-busy'
import { readableConversationTitle } from '../../composer-references'
import { cn } from '@/lib/utils'
import { ConversationActions } from './conversation-actions'
import { ConversationDeleteDialog } from './conversation-delete-dialog'

interface ConversationItemProps {
  conversation: AiConversation
  active: boolean
  pending: boolean
  onSelect: (id: string) => void
  onRename: (id: string, expected: string, title: string) => Promise<boolean>
  onDelete: (intent: ConversationRemovalIntent) => Promise<void>
}

export function ConversationItem({
  conversation,
  active,
  pending,
  onSelect,
  onRename,
  onDelete,
}: ConversationItemProps) {
  const itemRef = useRef<HTMLDivElement>(null)
  const title = readableConversationTitle(conversation.title)
  const [editing, setEditing] = useState(false)
  const originalTitleRef = useRef(conversation.title)
  const [saving, setSaving] = useState(false)
  const [draft, setDraft] = useState(title)
  const [removal, setRemoval] = useState<ConversationRemovalIntent | null>(null)
  const [deleting, setDeleting] = useState(false)
  const showPending = useDelayedBusy(pending || deleting)

  const requestRemoval = async () => {
    if (deleting) return

    const scope = useConversationReadScope.getState()

    setDeleting(true)

    try {
      const intent = await inspectConversationRemoval(conversation)

      if (scope !== useConversationReadScope.getState()) return
      if (!intent) throw new Error('会话已不存在，请刷新列表。')

      setRemoval(intent)
    } catch (error) {
      if (scope === useConversationReadScope.getState())
        toast.error(getErrorMessage(error))
    } finally {
      setDeleting(false)
    }
  }

  const commitRename = async () => {
    if (saving) return

    const next = draft.trim()
    const expected = originalTitleRef.current

    if (!next || next === readableConversationTitle(expected)) {
      setEditing(false)

      return
    }

    setSaving(true)

    try {
      if (await onRename(conversation.id, expected, next)) setEditing(false)
    } finally {
      setSaving(false)
    }
  }

  const startRename = () => {
    originalTitleRef.current = conversation.title
    setDraft(title)
    setEditing(true)
  }

  if (editing) {
    return (
      <div className='flex items-center gap-1'>
        <Input
          disabled={saving}
          value={draft}
          autoFocus
          className='h-9 flex-1 rounded-lg'
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) commitRename()
            if (e.key === 'Escape') setEditing(false)
          }}
        />
        <Button
          variant='ghost'
          size='icon-sm'
          aria-label='确认'
          aria-busy={saving}
          disabled={saving}
          onClick={commitRename}
        >
          <Check className='size-3.5' />
        </Button>
        <Button
          variant='ghost'
          size='icon-sm'
          aria-label='取消'
          disabled={saving}
          onClick={() => setEditing(false)}
        >
          <X className='size-3.5' />
        </Button>
      </div>
    )
  }

  return (
    <>
      <div ref={itemRef} className='group relative'>
        <Button
          type='button'
          variant='ghost'
          className={cn(
            'h-9 w-full justify-start rounded-lg pr-11 pl-2.5 text-left text-sm font-normal',
            active
              ? 'bg-accent font-medium text-accent-foreground'
              : 'text-foreground/80 hover:bg-accent/60 hover:text-foreground',
          )}
          onClick={() => onSelect(conversation.id)}
          aria-busy={pending || deleting}
          aria-pressed={active}
        >
          <span className='min-w-0 flex-1 truncate'>{title}</span>
        </Button>

        {/* 模糊遮罩覆盖完整操作区，左侧渐隐，避免长标题穿过图标。 */}
        <div className='pointer-events-none absolute inset-y-0 right-0 w-20 rounded-r-lg bg-accent/85 opacity-0 backdrop-blur-sm transition-opacity [mask-image:linear-gradient(to_left,black_75%,transparent)] group-focus-within:opacity-100 group-hover:opacity-100 motion-reduce:transition-none' />

        <div className='absolute inset-y-0 right-1 flex items-center'>
          {pending || deleting ? (
            <span className='mr-1.5 size-4'>
              {showPending && (
                <Spinner
                  className='size-4 text-muted-foreground'
                  aria-label={deleting ? '正在处理会话删除' : '正在打开对话'}
                />
              )}
            </span>
          ) : (
            <ConversationActions
              title={title}
              onRename={startRename}
              onDelete={requestRemoval}
            />
          )}
        </div>
      </div>

      <ConversationDeleteDialog
        title={removal ? readableConversationTitle(removal.title) : title}
        intent={removal}
        onOpenChange={(open) => {
          if (!open) setRemoval(null)
        }}
        onConfirm={() => {
          if (!removal || deleting) return

          setDeleting(true)
          onDelete(removal).finally(() => setDeleting(false))
        }}
        returnFocus={() =>
          itemRef.current?.querySelector<HTMLElement>(
            '[data-conversation-delete-trigger]',
          ) ??
          document.querySelector<HTMLElement>(
            '[data-assistant-new-conversation]',
          )
        }
      />
    </>
  )
}
