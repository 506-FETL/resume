import type { Issue } from './utils'
import type { ResumeSchema } from '@/lib/schema'
import { useEffect, useMemo, useRef } from 'react'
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

                      const excerpt =
                        issue && block
                          ? evidenceExcerpt(issue, path, text)
                          : null

                      const hit = excerpt ? text.indexOf(excerpt) : -1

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
                                block && 'w-full border-l-2 px-2 font-normal',
                                block &&
                                  (issue.severity === 'high'
                                    ? 'border-rose-400'
                                    : issue.severity === 'medium'
                                      ? 'border-amber-500'
                                      : 'border-sky-500'),
                                selected &&
                                  !excerpt &&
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
                              {excerpt && selected ? (
                                <>
                                  {text.slice(0, hit)}
                                  <mark
                                    className={cn(
                                      'rounded-sm text-inherit',
                                      issue.done
                                        ? 'bg-emerald-500/15'
                                        : tones[issue.severity],
                                    )}
                                  >
                                    {excerpt}
                                  </mark>
                                  {text.slice(hit + excerpt.length)}
                                </>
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
