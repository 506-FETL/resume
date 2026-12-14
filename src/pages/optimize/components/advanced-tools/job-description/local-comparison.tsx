import type { ResumeSchema } from '@/lib/schema'
import { Check, Plus, TextSearch, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { cn } from '@/lib/utils'
import { getResumeSections } from '../shared/resume'
import { findEvidence, keywordPattern, uniqueTerms } from '../shared/matches'
import { CopyText, EditResume } from '../shared/workspace'
import { jobTerms } from './keywords'

export function LocalComparison({
  description,
  resume,
  id,
  aiTerms,
}: {
  description: string
  resume: ResumeSchema
  id: string
  aiTerms?: string[]
}) {
  const [custom, setCustom] = useState<string[]>([])
  const [input, setInput] = useState('')
  const [selected, setSelected] = useState('')
  const sections = getResumeSections(resume)

  const automatic = useMemo(
    () => (aiTerms?.length ? aiTerms : jobTerms(description)),
    [description, aiTerms],
  )

  const terms = useMemo(
    () =>
      uniqueTerms([...custom, ...automatic]).map((term) => ({
        term,
        lines: findEvidence(sections, term),
      })),
    [custom, automatic, sections],
  )

  const hits = terms.filter((item) => item.lines.length)
  const missing = terms.filter((item) => !item.lines.length)

  const active =
    terms.find((item) => item.term === selected) ?? hits[0] ?? missing[0]

  const keyword = input.trim()

  const duplicate = terms.some(
    (item) => item.term.toLowerCase() === keyword.toLowerCase(),
  )

  if (!description && !custom.length) {
    const highlights = sections
      .filter(
        (section) =>
          section.key === 'skill_specialty' ||
          section.key.endsWith('_experience'),
      )
      .slice(0, 4)

    return (
      <section className='space-y-6'>
        <h3 className='text-lg font-semibold'>
          {highlights.length ? '经历与技能' : '暂无经历或技能'}
        </h3>
        {highlights.map((section) => (
          <div key={section.key} className='space-y-2'>
            <h4 className='flex items-center gap-2 font-medium'>
              <TextSearch className='size-4 text-blue-600 dark:text-blue-400' />
              {section.label}
            </h4>
            <p className='line-clamp-3 border-l-2 pl-3 leading-6 whitespace-pre-wrap text-muted-foreground'>
              {section.lines.join('\n')}
            </p>
          </div>
        ))}
        <EditResume id={id} />
      </section>
    )
  }

  const requirement =
    active && !active.lines.length
      ? description
          .split(/[。；\n]/)
          .find((line) => keywordPattern(active.term).test(line))
          ?.trim()
      : undefined

  return (
    <section className='space-y-5'>
      <div className='space-y-2'>
        <div className='flex items-baseline justify-between gap-2'>
          <h3 className='text-lg font-semibold'>关键词核对</h3>
          <span className='text-sm tabular-nums' role='status'>
            {terms.length
              ? `找到 ${hits.length} / ${terms.length} 个`
              : '未提取到关键词'}
          </span>
        </div>
        {terms.length > 0 && (
          <Progress
            aria-label='关键词出现比例'
            value={(hits.length / terms.length) * 100}
            className='[&>div]:bg-blue-500'
          />
        )}
      </div>
      {[hits, missing].map(
        (group, i) =>
          group.length > 0 && (
            <div key={i ? 'missing' : 'hits'} className='space-y-2'>
              <h4 className='text-sm font-medium'>
                {i ? '未在简历中找到' : '简历已提及'}
              </h4>
              <div className='flex flex-wrap gap-2'>
                {group.map(({ term }) => (
                  <Button
                    key={term}
                    size='sm'
                    variant='ghost'
                    aria-pressed={term === active.term}
                    onClick={() => setSelected(term)}
                    className={cn(
                      'h-auto min-h-8 max-w-full whitespace-normal aria-pressed:ring-1 aria-pressed:ring-current',
                      i
                        ? 'bg-amber-500/10 text-amber-800 hover:bg-amber-500/20 dark:text-amber-300'
                        : 'bg-emerald-500/10 text-emerald-800 hover:bg-emerald-500/20 dark:text-emerald-300',
                    )}
                  >
                    {!i && <Check className='size-3.5' />}
                    {term}
                  </Button>
                ))}
              </div>
            </div>
          ),
      )}
      <form
        className='flex items-center gap-2'
        onSubmit={(event) => {
          event.preventDefault()

          if (!keyword || duplicate) return

          setCustom([keyword, ...custom])
          setSelected(keyword)
          setInput('')
        }}
      >
        <Input
          aria-label='关注词'
          placeholder='关注词，如 SQL'
          value={input}
          maxLength={40}
          onChange={(e) => setInput(e.target.value)}
        />
        <Button variant='outline' disabled={!keyword || duplicate}>
          <Plus />
          {duplicate ? '已添加' : '添加'}
        </Button>
      </form>
      {active && (
        <div className='space-y-3 border-t pt-4'>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <h4 className='font-semibold'>
              {active.lines.length
                ? `“${active.term}”的出处`
                : requirement
                  ? `职位要求中的“${active.term}”`
                  : `简历中未找到“${active.term}”`}
            </h4>
            {custom.includes(active.term) && (
              <Button
                size='sm'
                variant='ghost'
                onClick={() =>
                  setCustom(custom.filter((t) => t !== active.term))
                }
              >
                <X />
                移除关注词
              </Button>
            )}
          </div>
          {active.lines.length
            ? active.lines.map(({ key, label, text }) => {
                const match = text.match(keywordPattern(active.term))

                return (
                  <div
                    key={key}
                    className='space-y-1 border-l-2 border-blue-500/40 pl-3 leading-6'
                  >
                    <p className='text-xs text-muted-foreground'>{label}</p>
                    <p>
                      {match && match.index !== undefined ? (
                        <>
                          {text.slice(0, match.index)}
                          <mark className='rounded bg-blue-500/15 text-inherit'>
                            {match[0]}
                          </mark>
                          {text.slice(match.index + match[0].length)}
                        </>
                      ) : (
                        text
                      )}
                    </p>
                  </div>
                )
              })
            : requirement && (
                <p className='leading-6 text-muted-foreground'>{requirement}</p>
              )}
          <div className='flex flex-wrap gap-2'>
            <EditResume id={id} />
            {missing.length > 0 && (
              <CopyText
                text={missing.map((item) => item.term).join('、')}
                label='复制未提及的词'
              />
            )}
          </div>
        </div>
      )}
    </section>
  )
}
