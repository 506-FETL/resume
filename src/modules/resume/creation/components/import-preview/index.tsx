import { useRef, useState } from 'react'
import { Check, ChevronDown, FileText, PanelLeft, Pencil } from 'lucide-react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { useIsMobile } from '@/hooks/viewport/use-mobile'
import { AnimatedContent } from '@/components/motion/animated-content'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { hasResumeContent } from '@/modules/import/application/mapping-service'
import { cn } from '@/lib/utils'
import { useCreationDraftStore } from '@/modules/resume/creation/draft-store'
import ImportReview from '../review'
import { ImportedContent } from './result'

export default function ImportPreview() {
  const draft = useCreationDraftStore((state) => state.draft)
  const resultRef = useRef<HTMLDivElement>(null)
  const [editing, setEditing] = useState(false)
  const mobile = useIsMobile()
  const [compare, setCompare] = useState(true)
  const [showOriginal, setShowOriginal] = useState(false)
  const reduced = useReducedMotion()
  const content = draft.content

  if (!content) return null

  const original = mobile ? showOriginal : compare
  const filled = hasResumeContent(content)

  return (
    <div className='flex h-full min-h-0 flex-col gap-3'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div className='flex w-full min-w-0 items-center gap-1.5 text-sm text-muted-foreground sm:w-auto sm:flex-1'>
          <FileText className='size-4 shrink-0' aria-hidden />
          <span className='truncate' title={draft.sourceName}>
            {draft.sourceName}
          </span>
        </div>
        <div className='flex w-full justify-between gap-2 sm:w-auto'>
          <Button
            size='sm'
            variant='ghost'
            aria-pressed={mobile ? undefined : original}
            className='aria-pressed:bg-muted'
            onClick={() =>
              mobile ? setShowOriginal(!showOriginal) : setCompare(!compare)
            }
          >
            <PanelLeft aria-hidden />
            {mobile ? (showOriginal ? '返回核对' : '查看原文') : '对照原文'}
          </Button>
          <Button
            variant={editing ? 'default' : 'outline'}
            size='sm'
            onClick={() => {
              setShowOriginal(false)
              resultRef.current?.scrollTo(0, 0)
              setEditing(!editing)
            }}
          >
            {editing ? <Check aria-hidden /> : <Pencil aria-hidden />}
            {editing ? '完成修改' : '修改内容'}
          </Button>
        </div>
      </div>
      <div
        className={cn(
          'grid min-h-0 flex-1 gap-5',
          !mobile && compare && 'grid-cols-[minmax(0,2fr)_minmax(0,3fr)]',
        )}
      >
        {original && (
          <aside
            aria-label='简历原文'
            tabIndex={0}
            className={cn(
              'overflow-auto overscroll-contain rounded-xl bg-muted/50 p-4 outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-5',
              !reduced && 'animate-in fade-in duration-(--ui-motion-base)',
            )}
          >
            <h3 className='mb-3 text-sm font-semibold'>原文</h3>
            <pre className='font-sans text-sm leading-7 whitespace-pre-wrap wrap-anywhere text-foreground/75'>
              {draft.sourceText}
            </pre>
          </aside>
        )}
        <div
          ref={resultRef}
          hidden={mobile && showOriginal}
          className='min-w-0 overflow-y-auto overscroll-contain rounded-xl border'
        >
          <div className='mx-auto max-w-2xl space-y-4 p-3 sm:p-5'>
            {(!filled || draft.warnings.length > 0) && (
              <div
                role='status'
                className='space-y-1 text-sm leading-6 text-amber-800 dark:text-amber-300'
              >
                {!filled && <p>未识别到简历内容，请手动填写或返回更换文件。</p>}
                {draft.warnings.map((warning) => (
                  <p key={warning}>{warning}</p>
                ))}
              </div>
            )}
            {!editing && draft.unassignedText && (
              <Collapsible className='rounded-lg bg-amber-500/10 px-3 py-2 text-amber-900 dark:text-amber-200'>
                <CollapsibleTrigger className='group flex w-full cursor-pointer items-center justify-between gap-2 text-left text-sm'>
                  <span>
                    {draft.unassignedText.split('\n').filter(Boolean).length}{' '}
                    行未归类，已保留原文
                  </span>
                  <ChevronDown
                    className={cn(
                      'size-4 shrink-0 group-data-[state=open]:rotate-180',
                      !reduced &&
                        'transition-transform duration-(--ui-motion-base)',
                    )}
                  />
                </CollapsibleTrigger>
                <CollapsibleContent
                  style={reduced ? { animationDuration: '0s' } : undefined}
                >
                  <pre className='mt-2 font-sans text-sm leading-6 whitespace-pre-wrap wrap-anywhere'>
                    {draft.unassignedText}
                  </pre>
                </CollapsibleContent>
              </Collapsible>
            )}
            <AnimatedContent animationKey={editing ? 'editing' : 'preview'}>
              {editing ? (
                <ImportReview />
              ) : (
                <ImportedContent content={content} />
              )}
            </AnimatedContent>
          </div>
        </div>
      </div>
    </div>
  )
}
