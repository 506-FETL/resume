import type { ComponentProps } from 'react'
import type { Finding, Suggestion } from '../../../types'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import {
  ResponsiveDialog,
  ResponsiveDialogTitle,
  ResponsiveDialogDescription,
} from '@/components/ui/responsive-dialog'
import { createDeferredComponent } from '@/components/deferred-content'
import { hasUnresolvedSuggestionInput } from '@/modules/optimization/domain/ats/result/suggestion-readiness'

const Content = createDeferredComponent<
  ComponentProps<typeof import('./content').default>
>(() => import('./content'), '修复详情')

interface Props {
  finding: Finding
  open: boolean
  opener: HTMLElement | null
  saving: boolean
  error: string
  canApply: boolean
  onClose: () => void
  apply: (suggestions: Suggestion[]) => Promise<void>
}

export default function IssueFix({
  finding,
  open,
  opener,
  saving,
  error,
  canApply,
  onClose,
  apply,
}: Props) {
  const [changes, setChanges] = useState<Suggestion[]>()
  const [ready, setReady] = useState(false)
  const suggestions = canApply && changes ? changes : finding.fix.suggestions

  const needsInput = hasUnresolvedSuggestionInput(
    suggestions.filter((item) => !item.fixed),
  )

  function close() {
    if (saving) return

    setChanges(undefined)
    onClose()
  }

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) close()
      }}
      returnFocusTo={opener}
      contentClassName='gap-0 md:h-[min(82dvh,40rem)] md:max-w-[min(49rem,calc(100vw-3rem))] data-[swipe-axis=y]:[--drawer-content-height:92dvh] data-[swipe-axis=y]:[--drawer-content-max-height:92dvh]'
    >
      <header className='min-w-0 shrink-0 border-b px-4 pt-2 pb-3 md:px-5 md:py-4 md:pr-14'>
        <ResponsiveDialogTitle className='line-clamp-2 text-base font-semibold wrap-anywhere'>
          {finding.title}
        </ResponsiveDialogTitle>
        <ResponsiveDialogDescription className='sr-only'>
          查看修改前后的内容，核对后应用到当前简历。
        </ResponsiveDialogDescription>
      </header>
      <Content
        finding={finding}
        editable={canApply}
        suggestions={suggestions}
        onChange={setChanges}
        onReadyChange={setReady}
        saving={saving}
      />
      {error && (
        <p role='alert' className='px-5 pb-3 text-sm text-destructive'>
          {error}
        </p>
      )}
      <footer className='flex shrink-0 justify-end gap-2 border-t p-4 pb-[max(env(safe-area-inset-bottom),1rem)]'>
        <Button variant='outline' disabled={saving} onClick={close}>
          {canApply ? '取消' : '关闭'}
        </Button>
        {canApply && (
          <Button
            disabled={!ready || saving || needsInput}
            aria-busy={saving}
            onClick={() => apply(suggestions)}
          >
            {saving && <Spinner />}
            {needsInput ? '补充后应用' : '确认应用'}
          </Button>
        )}
      </footer>
    </ResponsiveDialog>
  )
}
