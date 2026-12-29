import { type RefObject, useRef, useState } from 'react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
} from '@/components/ui/alert-dialog'
import { ArrowRight, X } from 'lucide-react'
import { ChoiceArt } from './artwork'
import { choiceGrid } from './layout'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Item, ItemActions, ItemContent, ItemTitle } from '@/components/ui/item'
import { useCreationDraftStore } from '@/modules/resume/creation/draft-store'
import type { CreationStep } from '@/modules/resume/creation/types'
import { resumeDraftStep } from '@/modules/resume/creation/utils'

const choices = [
  {
    step: 'import',
    title: '导入旧简历',
    description: '上传文件或粘贴文字',
  },
  {
    step: 'profile',
    title: '从示例开始',
    description: '按求职阶段挑选范例',
  },
  {
    step: 'blank',
    title: '新建空白简历',
    description: '选好模板，从头写起',
  },
  {
    step: 'job',
    title: '按岗位改写',
    description: '为已有简历生成岗位版',
  },
] as const

export function CreationChoices({
  go,
  onBlank,
  hasResumes,
  headingRef,
}: {
  go: (next: CreationStep) => void
  onBlank: () => void
  hasResumes: boolean
  headingRef: RefObject<HTMLHeadingElement | null>
}) {
  const reduced = useReducedMotion()
  const draft = useCreationDraftStore((state) => state.draft)
  const next = resumeDraftStep(draft)

  type Choice = (typeof choices)[number]['step'] | 'discard'

  const returnFocusRef = useRef<HTMLElement | null>(null)
  const [pending, setPending] = useState<Choice | null>(null)

  function confirm(step: Choice, target: HTMLElement) {
    returnFocusRef.current = target
    setPending(step)
  }

  function start(step: Choice) {
    if (step === 'blank') onBlank()
    else if (step !== 'discard') go(step)
  }

  async function replaceDraft() {
    const state = useCreationDraftStore.getState()

    if (!pending || state.draft !== draft || draft.creation) return

    returnFocusRef.current = headingRef.current

    try {
      await state.discard()

      if (useCreationDraftStore.getState().scope === state.scope) start(pending)
    } catch {
      // store 保留旧草稿并在创建面板显示失败原因。
    }
  }

  return (
    <div className='space-y-2.5 py-1'>
      {next !== 'choose' && (
        <Item variant='muted' size='sm' className='rounded-lg'>
          <ItemContent className='min-w-24'>
            <ItemTitle>
              {draft.creation
                ? '上次创建尚未完成'
                : draft.sourceText
                  ? '有一份导入草稿'
                  : '有一份未完成的简历'}
            </ItemTitle>
          </ItemContent>
          <ItemActions>
            <Button size='sm' variant='outline' onClick={() => go(next)}>
              {draft.creation
                ? '确认创建结果'
                : draft.sourceText
                  ? '继续导入'
                  : '继续创建'}
            </Button>
            {!draft.creation && (
              <Button
                variant='ghost'
                size='icon-sm'
                aria-label='清除草稿'
                onClick={(event) => confirm('discard', event.currentTarget)}
              >
                <X aria-hidden />
              </Button>
            )}
          </ItemActions>
        </Item>
      )}
      <div className={choiceGrid(hasResumes)}>
        {choices.map(({ step, title, description }) =>
          step === 'job' && !hasResumes ? null : (
            <Button
              key={step}
              variant='outline'
              type='button'
              className={cn(
                'group/choice relative h-auto min-h-21 min-w-0 justify-start gap-3 rounded-xl bg-muted/20 p-3 text-left whitespace-normal shadow-none hover:border-foreground/30 hover:bg-muted/50 sm:min-h-39 sm:flex-col sm:items-start sm:p-4',
                reduced && 'transition-none',
              )}
              disabled={Boolean(draft.creation)}
              onClick={(event) =>
                next !== 'choose' && step !== 'job'
                  ? confirm(step, event.currentTarget)
                  : start(step)
              }
            >
              <ChoiceArt type={step} />
              <span className='flex min-w-0 flex-1 flex-col gap-1'>
                <span className='text-[15px] font-semibold'>{title}</span>
                <span className='text-xs leading-5 font-normal text-muted-foreground'>
                  {description}
                </span>
              </span>
              <ArrowRight
                aria-hidden
                className={cn(
                  'mr-0.5 text-muted-foreground sm:absolute sm:top-5 sm:right-4',
                  !reduced &&
                    'transition-transform duration-(--ui-motion-fast) group-hover/choice:translate-x-0.5',
                )}
              />
            </Button>
          ),
        )}
      </div>
      <AlertDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null)
        }}
      >
        <AlertDialogContent
          onCloseAutoFocus={(event) => {
            const target = returnFocusRef.current

            if (!target?.isConnected) return

            event.preventDefault()
            target.focus({ preventScroll: true })
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>清除未完成的草稿？</AlertDialogTitle>
            <AlertDialogDescription>
              草稿中的原文、修改和模板选择都会丢失，已创建的简历不受影响。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>保留草稿</AlertDialogCancel>
            <AlertDialogAction onClick={replaceDraft}>
              {pending === 'discard' ? '清除草稿' : '清除并继续'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
