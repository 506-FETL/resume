import { backgroundFailure } from '@/lib/diagnostics'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { useMemo } from 'react'
import { countCommentGraphemes } from '@/modules/review/domain/anchors/graphemes.ts'
import { COMMENT_BODY_MAX_GRAPHEMES } from '@/modules/review/domain/limits'
import { useResumeCommentStore } from '../../comment-context'

export function CommentComposer({
  draftKey,
  placeholder = '输入评论',
  submitLabel = '发送',
  disabled = false,
  submitDisabled = false,
  pending = false,
  pendingLabel = '正在发送…',
  autoFocus = false,
  cancelLabel = '取消',
  onSubmit,
  onCancel,
}: {
  draftKey: string
  placeholder?: string
  submitLabel?: string
  disabled?: boolean
  submitDisabled?: boolean
  pending?: boolean
  pendingLabel?: string
  autoFocus?: boolean
  cancelLabel?: string
  onSubmit: (value: string) => Promise<boolean>
  onCancel?: () => void
}) {
  const value = useResumeCommentStore(
    (state) => state.draftsByThreadKey[draftKey] ?? '',
  )

  const setDraft = useResumeCommentStore((state) => state.setDraft)
  const count = useMemo(() => countCommentGraphemes(value), [value])
  const valid = value.trim().length > 0 && count <= COMMENT_BODY_MAX_GRAPHEMES

  return (
    <form
      className='space-y-2'
      onSubmit={(event) => {
        event.preventDefault()

        if (!valid || disabled || submitDisabled || pending) return

        onSubmit(value.trim()).catch(backgroundFailure.save)
      }}
    >
      <Textarea
        autoFocus={autoFocus}
        value={value}
        placeholder={placeholder}
        disabled={disabled || pending}
        aria-invalid={count > COMMENT_BODY_MAX_GRAPHEMES}
        className='max-h-40 min-h-20 resize-y'
        onChange={(event) => setDraft(draftKey, event.target.value)}
        onKeyDown={(event) => {
          if ((event.metaKey || event.ctrlKey) && event.key === 'Enter')
            event.currentTarget.form?.requestSubmit()
        }}
      />
      <div className='flex items-center justify-between gap-3'>
        <span
          className={cn(
            'text-xs text-muted-foreground',
            count > COMMENT_BODY_MAX_GRAPHEMES && 'text-destructive',
          )}
        >
          {count.toLocaleString()} /
          {COMMENT_BODY_MAX_GRAPHEMES.toLocaleString()}
        </span>
        <div className='flex gap-2'>
          {onCancel ? (
            <Button
              type='button'
              size='sm'
              variant='ghost'
              disabled={pending}
              onClick={onCancel}
            >
              {cancelLabel}
            </Button>
          ) : null}
          <Button
            type='submit'
            size='sm'
            disabled={!valid || disabled || submitDisabled || pending}
            aria-live='polite'
          >
            {pending ? <Spinner data-icon='inline-start' /> : null}
            {pending ? pendingLabel : submitLabel}
          </Button>
        </div>
      </div>
    </form>
  )
}
