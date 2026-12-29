import { AnimatedContent } from '@/components/motion/animated-content'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION } from '@/lib/motion'
import { textToResumeHtml } from '@/modules/import/domain/text'
import { SECTION_LABELS } from '@/modules/optimization/domain/preparation/const'
import type { ORDERType } from '@/modules/resume/contracts/fields'
import { cn } from '@/lib/utils'
import { ArrowRightLeft, ListTree, Plus, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { REVIEW_MODULES } from '@/modules/resume/flows/creation/const'
import { useCreationDraftStore } from '@/modules/resume/flows/creation/store'
import { populatedSections } from '@/modules/resume/flows/creation/utils'
import { ReviewInput } from '../review-input'
import { blankRow } from '../rows'

export function ImportReview() {
  const reduceMotion = useReducedMotion()
  const reducedDuration = reduceMotion ? '0s' : undefined
  const sectionRef = useRef<HTMLFieldSetElement>(null)
  const draft = useCreationDraftStore((state) => state.draft)
  const patch = useCreationDraftStore((state) => state.patch)
  const [activeSection, setActiveSection] = useState<ORDERType>('basics')
  const [destination, setDestination] = useState<ORDERType>('self_evaluation')
  const content = draft.content

  if (!content) return null

  const active = REVIEW_MODULES.find((item) => item.section === activeSection)!
  const section = content[activeSection] as unknown as Record<string, unknown>

  const rows = active.arrayKey
    ? (section[active.arrayKey] as Record<string, unknown>[])
    : [section]

  const populated = populatedSections(content)
  const locked = Boolean(draft.creation)

  function updateRow(index: number, key: string, value: unknown) {
    const next = structuredClone(content!)
    const target = next[activeSection] as unknown as Record<string, unknown>

    if (active.arrayKey)
      (target[active.arrayKey] as Record<string, unknown>[])[index][key] = value
    else target[key] = value

    patch({ content: next })
  }

  function moveRow(index: number, targetSection: ORDERType) {
    const targetModule = REVIEW_MODULES.find(
      (module) => module.section === targetSection,
    )!

    const next = structuredClone(content!)
    const original = rows[index]
    const converted = blankRow(targetModule)

    active.fields.forEach((field, fieldIndex) => {
      const target =
        targetModule.fields.find(
          (item) => item.kind === 'rich' && field.kind === 'rich',
        ) ??
        targetModule.fields.find(
          (item) => item.kind === 'duration' && field.kind === 'duration',
        ) ??
        (field.kind === undefined
          ? targetModule.fields.filter((item) => !item.kind)[fieldIndex]
          : undefined)

      if (target) converted[target.key] = original[field.key]
    })

    // 额外字段仍留在原文中；移动不改变用户的原始文本。
    const from = next[activeSection] as unknown as {
      items: Record<string, unknown>[]
    }

    const to = next[targetSection] as unknown as {
      items: Record<string, unknown>[]
    }

    from.items.splice(index, 1)
    to.items.push(converted)
    patch({ content: next })
    setActiveSection(targetSection)
  }

  function assignUnmatched() {
    const next = structuredClone(content!)

    const targetModule = REVIEW_MODULES.find(
      (module) => module.section === destination,
    )!

    const target = next[destination] as unknown as Record<string, unknown>
    const field = targetModule.fields.find((item) => item.kind === 'rich')!
    const html = textToResumeHtml(draft.unassignedText)

    if (targetModule.arrayKey) {
      const row = blankRow(targetModule)

      row[field.key] = html

      const targetRows = target[targetModule.arrayKey] as Record<
        string,
        unknown
      >[]

      targetRows.push(row)
    } else target[field.key] = `${target[field.key] ?? ''}${html}`

    patch({ content: next, unassignedText: '' })
    setActiveSection(destination)
  }

  return (
    <div className='flex min-h-0 flex-col gap-4'>
      <div className='min-w-0 space-y-4'>
        <Select
          value={activeSection}
          disabled={locked}
          onValueChange={(value) => setActiveSection(value as ORDERType)}
        >
          <SelectTrigger
            leadingIcon={<ListTree />}
            aria-label='编辑模块'
            className='w-full'
            style={{ transitionDuration: reducedDuration }}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent
            position='popper'
            style={{ animationDuration: reducedDuration }}
          >
            {REVIEW_MODULES.map(({ section: key }) => (
              <SelectItem key={key} value={key}>
                {SECTION_LABELS[key]}
                {!populated.includes(key) && (
                  <span className='ml-2 text-xs text-muted-foreground'>
                    未填写
                  </span>
                )}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <AnimatedContent animationKey={activeSection}>
          <fieldset
            ref={sectionRef}
            tabIndex={-1}
            disabled={locked}
            className='space-y-3 outline-none'
          >
            <legend className='sr-only'>{SECTION_LABELS[activeSection]}</legend>
            {rows.map((row, index) => (
              <div
                key={String(row.entryId ?? activeSection)}
                className={cn(
                  'space-y-3',
                  active.arrayKey && 'rounded-lg border p-3',
                )}
              >
                {active.arrayKey && (
                  <div className='flex items-center justify-between gap-2'>
                    <span className='text-xs text-muted-foreground'>
                      第 {index + 1} 条
                    </span>
                    <div className='flex items-center gap-1'>
                      {activeSection !== 'edu_background' && (
                        <Select
                          disabled={locked}
                          value=''
                          onValueChange={(value) =>
                            moveRow(index, value as ORDERType)
                          }
                        >
                          <SelectTrigger
                            leadingIcon={<ArrowRightLeft />}
                            aria-label={`移动第${index + 1}条到其他模块`}
                            size='sm'
                            className='max-w-28 text-xs'
                            style={{
                              transitionDuration: `${reduceMotion ? 0 : DURATION.fast}s`,
                            }}
                          >
                            <SelectValue placeholder='移动到…' />
                          </SelectTrigger>
                          <SelectContent
                            position='popper'
                            style={{
                              animationDuration: `${reduceMotion ? 0 : DURATION.fast}s`,
                            }}
                            onCloseAutoFocus={(event) => {
                              event.preventDefault()
                              sectionRef.current?.focus()
                            }}
                          >
                            {REVIEW_MODULES.filter(
                              (module) =>
                                module.arrayKey &&
                                module.section !== activeSection &&
                                module.section !== 'edu_background',
                            ).map((module) => (
                              <SelectItem
                                key={module.section}
                                value={module.section}
                              >
                                {SECTION_LABELS[module.section]}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                      <Button
                        variant='ghost'
                        size='icon-sm'
                        aria-label={`删除第${index + 1}条`}
                        onClick={() => {
                          const next = structuredClone(content)

                          const target = next[activeSection] as unknown as {
                            items: unknown[]
                          }

                          target.items.splice(index, 1)
                          patch({ content: next })
                        }}
                      >
                        <Trash2 className='size-3.5' />
                      </Button>
                    </div>
                  </div>
                )}
                <div className='grid gap-3 sm:grid-cols-2'>
                  {active.fields.map((field) => (
                    <ReviewInput
                      key={field.key}
                      field={field}
                      disabled={locked}
                      value={row[field.key]}
                      onChange={(value) => updateRow(index, field.key, value)}
                    />
                  ))}
                </div>
              </div>
            ))}
            {active.arrayKey && (
              <Button
                variant='outline'
                size='sm'
                onClick={() => {
                  const next = structuredClone(content)

                  const target = next[activeSection] as unknown as {
                    items: unknown[]
                  }

                  target.items.push(blankRow(active))
                  patch({ content: next })
                }}
              >
                <Plus className='size-3.5' />
                添加一条
              </Button>
            )}
          </fieldset>
        </AnimatedContent>
      </div>
      {draft.unassignedText && (
        <fieldset disabled={locked} className='space-y-3 rounded-lg border p-3'>
          <legend className='px-1 text-sm font-medium'>未归类内容</legend>
          <Textarea
            aria-label='未归类内容'
            value={draft.unassignedText}
            onChange={(event) =>
              patch({
                unassignedText: event.target.value,
              })
            }
            rows={4}
          />
          <div className='flex flex-wrap items-center gap-2'>
            <Select
              disabled={locked}
              value={destination}
              onValueChange={(value) => setDestination(value as ORDERType)}
            >
              <SelectTrigger
                leadingIcon={<ListTree />}
                aria-label='未归类内容放入模块'
                style={{
                  transitionDuration: `${reduceMotion ? 0 : DURATION.fast}s`,
                }}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent
                position='popper'
                style={{
                  animationDuration: `${reduceMotion ? 0 : DURATION.fast}s`,
                }}
              >
                {REVIEW_MODULES.filter((module) =>
                  module.fields.some((field) => field.kind === 'rich'),
                ).map((module) => (
                  <SelectItem key={module.section} value={module.section}>
                    {SECTION_LABELS[module.section]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant='outline' size='sm' onClick={assignUnmatched}>
              移入所选模块
            </Button>
          </div>
        </fieldset>
      )}
    </div>
  )
}
