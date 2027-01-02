import { personalServiceNotice } from '@/modules/model/flows/personal-service-notice'
import { useCurrentConnection } from '@/modules/model/flows/use-connections'
import type { RefObject } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Spinner } from '@/components/ui/spinner'
import { useShallow } from 'zustand/react/shallow'
import { ChevronDown, Sparkles, Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { cn } from '@/lib/utils'
import useUserStore from '@/modules/identity/store'
import { useResumeReviewStore } from '../../../review-store'
import { useResumeCheckStore } from '../../../store/checks'
import {
  cancelProofreading,
  runProofreading,
  undoCheckSuggestion,
} from '../../../utils/check-actions'

export function CheckPanelFooter({
  focusRef,
  centered,
}: {
  focusRef: RefObject<HTMLHeadingElement | null>
  centered: boolean
}) {
  const state = useResumeCheckStore(
    useShallow((s) => ({
      status: s.proofreadStatus,
      error: s.proofreadError,
      ready: s.ruleStatus === 'ready',
      aiCount: s.aiEvidence.length,
      canUndo: s.canUndo,
      busy: s.busy,
    })),
  )

  const review = useResumeReviewStore((s) => s.active)
  const connection = useCurrentConnection()
  const loggedIn = useUserStore((s) => !!s.currentUser)
  const { pathname, search, hash } = useLocation()
  const running = state.status === 'running'
  const disabled = review || state.busy || !state.ready

  const statusText = {
    running: '正在校对文字…',
    ready: '文字校对已完成',
    stale: '简历已修改，需重新校对',
    idle: '',
    error: '',
  }[state.status]

  return (
    <footer
      className={cn(
        'space-y-2.5 py-4',
        centered
          ? 'text-center'
          : 'sticky bottom-0 z-10 bg-background max-md:bg-popover border-t [@container_editor-drawer_(max-height:480px)]:static',
      )}
    >
      <div
        className={cn(
          'flex flex-wrap items-center gap-x-4 gap-y-2',
          centered ? 'flex-col' : 'justify-between',
        )}
      >
        <div
          className={cn(
            'empty:hidden text-xs leading-5 text-muted-foreground',
            centered && 'order-last',
          )}
        >
          {statusText && (
            <p className='font-medium text-foreground' role='status'>
              {statusText}
            </p>
          )}
          {!running && loggedIn && (
            <p className='wrap-anywhere'>
              {connection
                ? personalServiceNotice(connection, '简历文字')
                : '将简历文字发送给 AI，使用现有 AI 额度。'}
            </p>
          )}
        </div>
        {running ? (
          <Button
            size='sm'
            variant='outline'
            onClick={() => cancelProofreading()}
          >
            <Spinner aria-hidden />
            取消校对
          </Button>
        ) : !loggedIn && !disabled ? (
          <Button
            asChild
            variant={centered ? 'default' : 'outline'}
            className={cn(!centered && 'w-full')}
          >
            <Link
              to={
                '/login?redirect=' +
                encodeURIComponent(pathname + search + hash)
              }
            >
              <Sparkles />
              登录后使用 AI 文字校对
            </Link>
          </Button>
        ) : (
          <Button
            variant={centered ? 'default' : 'outline'}
            disabled={disabled}
            onClick={() => runProofreading()}
          >
            <Sparkles />
            {state.status === 'error'
              ? '重试 AI 文字校对'
              : state.status === 'ready' || state.status === 'stale'
                ? '重新校对'
                : 'AI 文字校对'}
          </Button>
        )}
      </div>
      {state.error && (
        <p role='alert' className='text-sm text-destructive wrap-anywhere'>
          {state.error}
        </p>
      )}
      {state.aiCount > 0 && (
        <Collapsible>
          <CollapsibleTrigger
            className={cn(
              'flex items-center gap-1 text-xs text-amber-700 dark:text-amber-300 data-[state=open]:[&>svg]:rotate-180',
              centered && 'mx-auto',
            )}
          >
            <ChevronDown className='size-3.5' />
            {state.aiCount} 处内容使用过 AI 修改
          </CollapsibleTrigger>
          <CollapsibleContent className='overflow-hidden pt-2 empty:hidden text-xs leading-5 text-muted-foreground'>
            请核实公司、日期和成果。
          </CollapsibleContent>
        </Collapsible>
      )}
      {state.canUndo && (
        <Button
          size='sm'
          variant='ghost'
          disabled={review || state.busy}
          onClick={() => {
            focusRef.current?.focus({ preventScroll: true })
            undoCheckSuggestion()
          }}
        >
          <Undo2 />
          撤销上次修改
        </Button>
      )}
    </footer>
  )
}
