import { createPortal } from 'react-dom'
import { AddEntrySlotContext } from '../../sidebar/entry-slot'
import type { ReactNode } from 'react'
import type {
  FieldArrayWithId,
  FieldPath,
  FieldPathValue,
  FieldValues,
  UseFormReturn,
} from 'react-hook-form'
import type { ORDERType } from '@/modules/resume/contracts/fields'
import { use, useEffect, useRef } from 'react'
import { useEntryLabels, type EntryListProps } from './use-entry-labels'
import { EntrySelection } from './entry-selection'
import { EntryPicker } from './entry-picker'
import { Eye, EyeOff, Plus, Trash2 } from 'lucide-react'
import { motion } from 'motion/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { Button } from '@/components/ui/button'
import { Form } from '@/components/ui/form'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { DURATION, EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { usePreparationUiStore } from '../../../preparation-store'

interface ResumeFieldFormSectionProps<TFieldValues extends FieldValues> {
  sync: ReactNode
  form: UseFormReturn<TFieldValues>
  fields: (FieldArrayWithId<TFieldValues> & { entryId: string })[]
  remove: (index: number | number[]) => void
  onAddItem: () => string | undefined
  move: (from: number, to: number) => void
  formId: string
  section: ORDERType
  nameFields: [string, string, string]
  title: string
  addLabel: string
  className?: string
  renderItem: (
    index: number,
    field: FieldArrayWithId<TFieldValues>,
  ) => ReactNode
}

function EntryDeleteTitle({
  index,
  ...props
}: EntryListProps & { index: number }) {
  const entry = useEntryLabels(props)[index]

  return (
    <AlertDialogTitle className='wrap-anywhere'>
      删除「{entry.label}」？
    </AlertDialogTitle>
  )
}

export function ResumeFieldFormSection<T extends FieldValues>({
  sync,
  form,
  fields,
  remove,
  onAddItem,
  move,
  formId,
  title,
  section,
  nameFields,
  addLabel,
  className,
  renderItem,
}: ResumeFieldFormSectionProps<T>) {
  const slot = use(AddEntrySlotContext)
  const reduced = useReducedMotion()
  const selected = usePreparationUiStore((state) => state.entries[section])
  const select = usePreparationUiStore((state) => state.selectEntry)
  const ids = fields.map((item) => item.entryId)
  const index = Math.max(0, ids.indexOf(selected ?? ''))
  const id = ids[index]
  const multiple = fields.length > 1
  const rowRef = useRef<HTMLDivElement>(null)
  const focusNewRef = useRef<string | null>(null)
  const hiddenPath = `items.${index}.hidden` as FieldPath<T>
  const hidden = form.watch(hiddenPath)

  const choose = (entryId: string) => {
    select(section, entryId)

    rowRef.current
      ?.closest('[data-section-scroll]')
      ?.scrollTo({ top: 0, behavior: 'instant' })
  }

  useEffect(() => {
    if (id && id !== selected) select(section, id)
    if (!id || id !== focusNewRef.current) return

    focusNewRef.current = null
    rowRef.current?.querySelector('input')?.focus()
  }, [id, select, selected, section])

  const addRef = useRef<HTMLButtonElement>(null)

  const add = (
    <div className='flex items-center gap-1'>
      <EntrySelection
        ids={ids}
        nameFields={nameFields}
        title={title}
        addRef={addRef}
        onDelete={(selection) => {
          const indices = ids.flatMap((item, i) =>
            selection.has(item) ? [i] : [],
          )

          if (!indices.length) return

          const next =
            ids.slice(index).find((item) => !selection.has(item)) ??
            ids
              .slice(0, index)
              .reverse()
              .find((item) => !selection.has(item))

          if (next) choose(next)

          remove(indices)
        }}
      />
      <Button
        ref={addRef}
        type='button'
        variant='outline'
        size='sm'
        data-resume-field-add
        aria-label={addLabel}
        className='max-md:h-9 max-[350px]:px-2'
        onClick={() => {
          const added = onAddItem()

          if (added) {
            focusNewRef.current = added
            choose(added)
          }
        }}
      >
        <Plus />
        <span className='@max-[365px]/panel:hidden'>{addLabel}</span>
        <span className='@min-[365px]/panel:hidden'>添加</span>
      </Button>
    </div>
  )

  return (
    <Form {...form}>
      {sync}
      {slot ? createPortal(add, slot) : add}
      {multiple && (
        <div className='sticky top-0 z-10 flex min-w-0 border-b bg-background pb-2 mb-4 max-md:bg-popover'>
          <EntryPicker
            ids={ids}
            nameFields={nameFields}
            index={index}
            move={move}
            choose={choose}
            title={title}
          />
        </div>
      )}
      <form
        id={formId}
        onSubmit={(event) => event.preventDefault()}
        className={cn('flex min-w-0 flex-col gap-4', className)}
      >
        {!id && (
          <span className='text-sm text-muted-foreground'>暂无{title}</span>
        )}
        {id && (
          <motion.div
            data-resume-field-row
            ref={rowRef}
            key={fields[index].id + ':' + index}
            initial={reduced ? false : { opacity: 0, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: reduced ? 0 : DURATION.fast,
              ease: EASE.out,
            }}
            className='flex min-w-0 flex-col gap-4 [&_input:not(:focus)]:text-ellipsis'
          >
            {renderItem(index, fields[index])}
            <div className='flex items-center justify-between border-t pt-3 text-muted-foreground'>
              <Button
                type='button'
                variant='ghost'
                size='sm'
                aria-label={(hidden ? '显示' : '隐藏') + title}
                onClick={() =>
                  form.setValue(
                    hiddenPath,
                    !hidden as FieldPathValue<T, typeof hiddenPath>,
                    {
                      shouldDirty: true,
                    },
                  )
                }
              >
                {hidden ? <Eye /> : <EyeOff />}
                {hidden ? '在简历中显示' : '从简历中隐藏'}
              </Button>
              {multiple && (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button
                      type='button'
                      variant='ghost'
                      size='sm'
                      data-resume-field-remove
                      aria-label={'删除' + title + '#' + (index + 1)}
                      className='hover:text-destructive'
                    >
                      <Trash2 />
                      删除此条
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <EntryDeleteTitle
                        ids={ids}
                        nameFields={nameFields}
                        index={index}
                        title={title}
                      />
                      <AlertDialogDescription className='sr-only'>
                        将从简历中移除这条{title}。
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>取消</AlertDialogCancel>
                      <AlertDialogAction
                        variant='destructive'
                        onClick={() => {
                          const next = ids[index + 1] ?? ids[index - 1]

                          focusNewRef.current = next
                          choose(next)
                          remove(index)
                        }}
                      >
                        删除
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              )}
            </div>
          </motion.div>
        )}
      </form>
    </Form>
  )
}
