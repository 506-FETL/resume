import { EyeOff, ListChecks, Trash2 } from 'lucide-react'
import { useRef, useState, type RefObject } from 'react'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { useEntryLabels, type EntryListProps } from './use-entry-labels'

interface SelectionProps extends EntryListProps {
  onDelete: (selected: Set<string>) => void
}

function SelectionList(props: SelectionProps) {
  const entries = useEntryLabels(props)
  const [selected, setSelected] = useState(() => new Set<string>())
  const checked = new Set(props.ids.filter((id) => selected.has(id)))
  const all = checked.size === props.ids.length

  return (
    <>
      <div className='flex items-center justify-between gap-2 px-5 py-4 border-b'>
        <AlertDialogTitle>批量删除{props.title}</AlertDialogTitle>
        <AlertDialogDescription className='sr-only'>
          勾选要从简历中删除的记录，确认后将同时移除所选内容。
        </AlertDialogDescription>
        <label className='flex h-8 cursor-pointer items-center gap-2 text-sm'>
          <Checkbox
            checked={all || (checked.size > 0 ? 'indeterminate' : false)}
            onCheckedChange={(value) =>
              setSelected(new Set(value ? props.ids : []))
            }
          />
          全选
        </label>
      </div>
      <div className='min-h-0 overflow-y-auto overscroll-contain p-2'>
        {entries.map(({ id, name, detail, hidden }, i) => (
          <label
            key={id}
            className='flex cursor-pointer items-center gap-3 rounded-lg py-3 px-3 hover:bg-muted/70 has-[[data-state=checked]]:bg-muted motion-safe:transition-colors'
          >
            <Checkbox
              checked={checked.has(id)}
              onCheckedChange={(value) => {
                const next = new Set(checked)

                if (value) next.add(id)
                else next.delete(id)

                setSelected(next)
              }}
            />
            <span className='min-w-0 flex-1 text-sm wrap-anywhere'>
              <span className='font-medium'>{name}</span>
              {detail && (
                <span className='block text-xs text-muted-foreground mt-1'>
                  {detail}
                </span>
              )}
            </span>
            {hidden && (
              <>
                <EyeOff aria-hidden className='size-4 text-muted-foreground' />
                <span className='sr-only'>已隐藏</span>
              </>
            )}
            <span className='tabular-nums text-xs text-muted-foreground'>
              #{i + 1}
            </span>
          </label>
        ))}
      </div>
      <div className='border-t flex items-center justify-end gap-2 px-5 py-4'>
        <AlertDialogCancel>取消</AlertDialogCancel>
        <AlertDialogAction
          variant='destructive'
          disabled={!checked.size}
          onClick={() => props.onDelete(checked)}
        >
          <Trash2 />
          确认删除{checked.size > 0 && '（' + checked.size + '）'}
        </AlertDialogAction>
      </div>
    </>
  )
}

export function EntrySelection({
  addRef,
  ...props
}: SelectionProps & { addRef: RefObject<HTMLButtonElement | null> }) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const multiple = props.ids.length > 1

  return (
    <AlertDialog>
      {multiple && (
        <AlertDialogTrigger asChild>
          <Button
            ref={triggerRef}
            variant='ghost'
            size='sm'
            type='button'
            className='max-md:h-9 px-2 text-muted-foreground'
          >
            <ListChecks className='@max-[365px]/panel:hidden' />
            多选
          </Button>
        </AlertDialogTrigger>
      )}
      <AlertDialogContent
        data-editor-controls
        className='flex max-h-[85dvh] w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden p-0 data-[size=default]:max-w-md data-[size=default]:sm:max-w-md'
        onCloseAutoFocus={(event) => {
          event.preventDefault()

          const target = triggerRef.current ?? addRef.current

          target?.focus({ preventScroll: true })
        }}
      >
        <SelectionList {...props} />
      </AlertDialogContent>
    </AlertDialog>
  )
}
