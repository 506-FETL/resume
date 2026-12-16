import type { Issue } from './utils'
import type { ResumeSchema } from '@/lib/schema'
import { useEffect, useMemo, useRef } from 'react'
import { MessageSquareText } from 'lucide-react'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { documentSections, targetsForPath, evidenceExcerpt } from './utils'

interface Props {
  resume: ResumeSchema
  active?: Issue
  issues: Issue[]
  onSelect: (id: string) => void
  visible: boolean
}

const tones = {
  high: 'bg-rose-500/10 decoration-rose-500/70 hover:bg-rose-500/20',
  medium: 'bg-amber-500/15 decoration-amber-500 hover:bg-amber-500/25',
  low: 'bg-sky-500/10 decoration-sky-500/70 hover:bg-sky-500/20',
}

const annotationTones = {
  high: 'text-rose-600 dark:text-rose-400',
  medium: 'text-amber-600 dark:text-amber-400',
  low: 'text-sky-600 dark:text-sky-400',
}

function AnnotatedParagraph({
  issue,
  path,
  text,
  selected,
}: {
  issue: Issue
  path: string
  text: string
  selected: boolean
}) {
  const excerpt = evidenceExcerpt(issue, path, text) ?? text
  const start = text.indexOf(excerpt)
  const Highlight = selected ? 'mark' : 'span'

  return (
    <>
      {text.slice(0, start)}
      {/* 保留静态纵向位置，让页边批注跟随证据所在行。 */}
      <span
        aria-hidden='true'
        className={cn(
          'absolute right-full inline-flex h-[1lh] w-5 items-center justify-center sm:w-7',
          issue.done
            ? 'text-emerald-600 dark:text-emerald-400'
            : annotationTones[issue.severity],
        )}
      >
        <MessageSquareText
          className={cn('size-3.5', selected && 'fill-current/15')}
        />
      </span>
      <Highlight
        className={cn(
          'text-inherit transition-colors duration-[inherit] ease-(--ui-motion-enter-ease)',
          selected
            ? issue.done
              ? 'bg-emerald-500/15'
              : tones[issue.severity]
            : 'group-hover/button:bg-muted',
        )}
      >
        {excerpt}
      </Highlight>
      {text.slice(start + excerpt.length)}
    </>
  )
}

export default function SourceDocument({
  resume,
  active,
  issues,
  onSelect,
  visible,
}: Props) {
  const sections = useMemo(
    () => documentSections(resume, issues),
    [resume, issues],
  )

  const pageRef = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion()
  const selection = active?.id
  const primary = active?.paths[0]

  useEffect(() => {
    const root = pageRef.current

    if (!visible || !root || !selection) return

    const targets = Array.from(
      root.querySelectorAll<HTMLElement>('[aria-pressed="true"]'),
    )

    const field =
      targets.find((node) => node.dataset.path === primary) ?? targets[0]

    const mark = field?.querySelector('mark') ?? field
    const scroll = root.parentElement

    if (!mark || !scroll) return

    const box = scroll.getBoundingClientRect()
    const target = mark.getBoundingClientRect()

    if (target.top >= box.top + 12 && target.bottom <= box.bottom - 12) return

    scroll.scrollTo({
      top:
        scroll.scrollTop + target.top - box.top - Math.min(96, box.height / 4),
      behavior: reduced ? 'instant' : 'smooth',
    })
  }, [selection, primary, visible, reduced, sections])

  if (!sections.length)
    return (
      <p className='py-12 text-center text-sm text-muted-foreground'>
        简历还没有正文
      </p>
    )

  return (
    <div
      ref={pageRef}
      className='mx-auto min-h-full max-w-[50rem] space-y-6 rounded-sm bg-background px-5 py-7 text-[13px] leading-[1.85] wrap-anywhere shadow-xs ring-1 ring-border/80 select-text sm:px-9 sm:py-9 lg:px-7 xl:px-10'
    >
      {sections.map(({ key, label, groups }) => {
        const basics = key === 'basics'

        const list = [
          'hobbies',
          'skill_specialty',
          'honors_certificates',
        ].includes(key)

        return (
          <section key={key} aria-label={label} className='space-y-2.5'>
            {!basics && (
              <h4 className='flex items-center gap-3 text-[15px] font-semibold tracking-wide after:h-px after:flex-1 after:bg-border'>
                {label}
              </h4>
            )}
            <div
              className={cn(
                list
                  ? 'flex flex-wrap items-baseline gap-x-4 gap-y-1'
                  : 'space-y-4',
              )}
            >
              {groups.map((group) => (
                <div
                  key={group[0].path}
                  className={cn(
                    'flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1.5',
                    group[0].block && 'w-full',
                  )}
                >
                  {group.map(
                    (
                      { key: attr, label: fieldLabel, text, path, block },
                      index,
                    ) => {
                      const name = path === 'basics.name'

                      const heading =
                        !list &&
                        path.includes('.items.') &&
                        index === 0 &&
                        !block

                      const date = /duration$/i.test(attr)
                      const matches = targetsForPath(issues, path)

                      const issue =
                        matches.find((item) => item.id === selection) ??
                        matches.find((item) => !item.done)

                      const selected = issue?.id === selection && Boolean(issue)
                      const value = text || fieldLabel + '未填写'

                      const showLabel =
                        !!text &&
                        (key === 'job_intent' ||
                          key === 'application_info' ||
                          path.startsWith('basics.customFields') ||
                          (basics &&
                            !['name', 'email', 'phone', 'workYears'].includes(
                              attr,
                            )))

                      return (
                        <div
                          key={path}
                          className={cn(
                            'min-w-0 max-w-full text-foreground/80',
                            name &&
                              'mb-0.5 w-full text-2xl leading-tight font-semibold tracking-tight text-foreground',
                            heading &&
                              'text-[14px] font-semibold text-foreground',
                            block && 'w-full whitespace-pre-wrap',
                            date &&
                              'ml-auto text-xs text-muted-foreground tabular-nums',
                          )}
                        >
                          {showLabel && (
                            <span className='mr-1.5 text-muted-foreground'>
                              {fieldLabel}
                            </span>
                          )}
                          {issue ? (
                            <Button
                              type='button'
                              variant='ghost'
                              aria-label={
                                fieldLabel + '，' + issue.finding.title
                              }
                              aria-pressed={selected}
                              onClick={() => onSelect(issue.id)}
                              data-path={path}
                              style={
                                reduced
                                  ? { transitionDuration: '0s' }
                                  : undefined
                              }
                              className={cn(
                                'inline h-auto max-w-full rounded-sm border-0 px-1 py-0 text-left align-baseline text-[length:inherit] leading-[inherit] font-[inherit] whitespace-pre-wrap decoration-1 underline-offset-4 select-text',
                                block &&
                                  'relative block w-full rounded-none px-0 font-normal hover:bg-transparent hover:text-inherit dark:hover:bg-transparent',
                                selected &&
                                  !block &&
                                  (issue.done
                                    ? 'bg-emerald-500/15'
                                    : tones[issue.severity]),
                                !block && 'underline',
                                !block && !selected && 'decoration-dotted',
                                !block &&
                                  !selected &&
                                  (issue.severity === 'high'
                                    ? 'decoration-rose-500'
                                    : issue.severity === 'medium'
                                      ? 'decoration-amber-600'
                                      : 'decoration-sky-600'),
                              )}
                            >
                              {block ? (
                                <AnnotatedParagraph
                                  issue={issue}
                                  path={path}
                                  text={value}
                                  selected={selected}
                                />
                              ) : (
                                value
                              )}
                            </Button>
                          ) : (
                            value
                          )}
                        </div>
                      )
                    },
                  )}
                </div>
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}
