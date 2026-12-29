import { libraryLayout } from '@/flows/resume/first-open/library-layout'
import { ListChecks, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { deferDialog } from '@/components/deferred-dialog'
import type { ResumeItem } from '@/store/resume-library/items/item'
import type { LibrarySelection } from '../../hooks/use-library-selection'

const SelectionDialog = deferDialog(
  () => import('./delete-selection'),
  '删除选中的简历',
)

export function DeleteSelectionDialog({ state }: { state: LibrarySelection }) {
  return (
    <SelectionDialog open={state.open} onClose={() => state.setOpen(false)}>
      {(Content) => <Content state={state} />}
    </SelectionDialog>
  )
}

export function SelectionBar({
  state,
  items,
  loading,
}: {
  state: LibrarySelection
  items: ResumeItem[]
  loading: boolean
}) {
  const { selection, toggle, toggleMode, busy, syncing } = state
  const available = items.filter((item) => !syncing.has(item.resume_id))

  const selectedHere = available.filter((item) =>
    selection?.has(item.resume_id),
  ).length

  const all = selectedHere > 0 && selectedHere === available.length

  return (
    <>
      {selection && (
        <>
          <label className='flex min-h-9 cursor-pointer items-center gap-2 text-sm font-medium'>
            <Checkbox
              className='cursor-pointer'
              disabled={busy || loading || !available.length}
              checked={all || (selectedHere ? 'indeterminate' : false)}
              onCheckedChange={() => toggle(available, !all)}
            />
            全选本页
          </label>
          <span
            role='status'
            className='mr-auto text-xs text-muted-foreground tabular-nums'
          >
            已选 {selection.size} 份
          </span>
        </>
      )}
      <Button
        variant={selection ? 'ghost' : 'outline'}
        disabled={busy || (!selection && (loading || !available.length))}
        onClick={toggleMode}
        className={libraryLayout.select}
      >
        {selection ? (
          '取消'
        ) : (
          <>
            <ListChecks />
            多选
          </>
        )}
      </Button>
      {selection && (
        <Button
          variant='destructive'
          ref={state.deleteRef}
          disabled={busy || loading || !state.deletable.length}
          className='cursor-pointer px-2.5 sm:px-3'
          onClick={(event) => {
            event.currentTarget.focus({ preventScroll: true })
            state.setOpen(true)
          }}
        >
          <Trash2 className='max-[360px]:hidden' />
          删除
        </Button>
      )}
    </>
  )
}
