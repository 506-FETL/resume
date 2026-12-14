import type { ResumeToolContext } from '@/features/optimization-tools/types'
import { ArrowDownToLine, ChevronRight, Quote } from 'lucide-react'
import useAtsStore from '../../../store'
import { useMemo, useState, useRef } from 'react'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { CopyText, EditResume, Workspace } from '../shared/workspace'
import { SourcePicker } from './source-picker'
import { guides } from './const'
import { suggestGuide, writingSamples } from './utils'

export default function BenchmarkTool({
  resumeContext,
}: {
  resumeContext: ResumeToolContext
}) {
  const { resume, resumeId } = resumeContext
  const suggested = useMemo(() => suggestGuide(resume), [resume])
  const samples = useMemo(() => writingSamples(resume), [resume])
  const [role, setRole] = useState('')
  const [index, setIndex] = useState(0)
  const draftKey = resumeContext.resumeType + ':' + resumeId
  const draft = useAtsStore((state) => state.writingDrafts[draftKey] ?? '')
  const setDraft = useAtsStore((state) => state.setWritingDraft)
  const draftRef = useRef<HTMLTextAreaElement>(null)
  const guide = guides.find((item) => item.key === role) ?? suggested
  const topic = guide.topics[index]

  function append(text: string) {
    const next = draft ? draft + '\n' + text : text

    setDraft(draftKey, next)

    requestAnimationFrame(() => {
      const field = draftRef.current

      if (!field) return

      field.focus({ preventScroll: true })
      field.setSelectionRange(next.length, next.length)
      field.scrollIntoView({ block: 'nearest' })
    })
  }

  return (
    <Workspace
      side={
        <>
          <div className='space-y-3'>
            <h3 className='text-base font-semibold'>目标岗位</h3>
            <Select
              value={guide.key}
              onValueChange={(value) => {
                setRole(value)
                setIndex(0)
              }}
            >
              <SelectTrigger
                aria-label='目标岗位'
                className='w-full bg-background'
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {guides.map((item) => (
                  <SelectItem key={item.key} value={item.key}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className='space-y-2' role='group' aria-label='写作主题'>
            {guide.topics.map((item, i) => (
              <Button
                key={item.title}
                variant='ghost'
                aria-pressed={i === index}
                onClick={() => setIndex(i)}
                className={cn(
                  'h-auto w-full justify-start gap-3 px-3 py-3 text-left whitespace-normal',
                  i === index &&
                    'bg-background font-semibold shadow-xs hover:bg-background',
                )}
              >
                <span className='text-xs tabular-nums opacity-65'>
                  0{i + 1}
                </span>
                <span className='min-w-0 flex-1'>{item.title}</span>
                {i === index && <ChevronRight />}
              </Button>
            ))}
          </div>
        </>
      }
    >
      <section className='space-y-4'>
        <h3 className='text-lg leading-7 font-semibold tracking-tight'>
          {topic.question}
        </h3>
        <div className='space-y-2 rounded-lg bg-muted/60 p-4'>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <h4 className='flex items-center gap-2 font-medium'>
              <Quote className='size-4' />
              参考句式
            </h4>
            <Button
              variant='ghost'
              size='sm'
              onClick={() => append(topic.example)}
            >
              <ArrowDownToLine />
              加入草稿
            </Button>
          </div>
          <p className='leading-7'>{topic.example}</p>
        </div>
      </section>
      <SourcePicker
        key={guide.key + index}
        samples={samples}
        words={topic.words}
        onQuote={append}
      />
      <div className='space-y-3'>
        <div className='flex items-center justify-between gap-2'>
          <label htmlFor='role-draft' className='font-medium'>
            我的草稿
          </label>
          {draft.trim() && (
            <span
              id='role-draft-note'
              className='text-xs text-muted-foreground'
            >
              刷新后草稿会丢失
            </span>
          )}
        </div>
        <Textarea
          ref={draftRef}
          id='role-draft'
          value={draft}
          onChange={(event) => setDraft(draftKey, event.target.value)}
          aria-describedby={draft.trim() ? 'role-draft-note' : undefined}
          className='max-h-64 min-h-32 p-3 leading-6'
        />
        <div className='flex flex-wrap justify-end gap-2'>
          <EditResume id={resumeId} />
          <CopyText
            label='复制草稿'
            className='bg-primary text-primary-foreground hover:bg-primary/80 hover:text-primary-foreground'
            text={draft}
          />
        </div>
      </div>
    </Workspace>
  )
}
