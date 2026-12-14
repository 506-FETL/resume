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
import {
  ArrowRight,
  FilePlus2,
  FileText,
  Target,
  Upload,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from '@/components/ui/item'
import { useCreationDraftStore } from '../../store'
import type { CreationStep } from '../../types'
import { resumeDraftStep } from '../../utils'

const choices = [
  {
    step: 'import',
    title: '导入旧简历',
    description: 'PDF、DOCX 或粘贴文字',
    icon: Upload,
  },
  {
    step: 'profile',
    title: '从示例开始',
    description: '填入示例内容，之后可替换',
    icon: FileText,
  },
  {
    step: 'blank',
    title: '新建空白简历',
    description: '只选排版，内容自己写',
    icon: FilePlus2,
  },
  {
    step: 'job',
    title: '按岗位改写',
    description: '用已有简历生成岗位版本',
    icon: Target,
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
                ? '上次创建尚未确认'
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
      {choices.map(({ step, title, description, icon: Icon }) =>
        step === 'job' && !hasResumes ? null : (
          <Item
            key={step}
            variant='outline'
            className='h-auto flex-nowrap justify-start rounded-lg text-left whitespace-normal shadow-none'
            render={
              <Button
                variant='outline'
                type='button'
                disabled={Boolean(draft.creation)}
                onClick={(event) =>
                  next !== 'choose' && step !== 'job'
                    ? confirm(step, event.currentTarget)
                    : start(step)
                }
              />
            }
          >
            <ItemMedia variant='icon'>
              <Icon className='size-5 text-muted-foreground' aria-hidden />
            </ItemMedia>
            <ItemContent className='min-w-0'>
              <ItemTitle>{title}</ItemTitle>
              <ItemDescription className='text-xs'>
                {description}
              </ItemDescription>
            </ItemContent>
            <ArrowRight aria-hidden className='text-muted-foreground' />
          </Item>
        ),
      )}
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
