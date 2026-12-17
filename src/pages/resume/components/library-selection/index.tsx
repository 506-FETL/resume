import { Cloud, HardDrive, ListChecks, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Spinner } from '@/components/ui/spinner'
import type { ResumeItem } from '@/store/resume-library/item'
import type { LibrarySelection } from '../../hooks/use-library-selection'
import TemplateBadge from '../template-badge'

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
        className='shrink-0 cursor-pointer px-2.5 sm:px-3'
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
          disabled={busy || loading || !selection.size}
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

export function DeleteSelectionDialog({ state }: { state: LibrarySelection }) {
  const { open, setOpen, busy, confirm, restoreFocus, rows } = state
  const local = rows.filter((item) => item.isOffline).length
  const cloud = rows.length - local

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        showCloseButton={false}
        className='max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] gap-4 p-5 sm:max-w-md'
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          restoreFocus()
        }}
      >
        <DialogHeader>
          <DialogTitle className='text-lg font-semibold'>
            删除选中的 {rows.length} 份简历？
          </DialogTitle>
          <DialogDescription className='leading-relaxed'>
            {cloud > 0 &&
              `${cloud} 份云端简历及其历史版本、评论将永久删除，分享链接也会失效。`}
            {local > 0 &&
              `${local} 份本地简历将从此浏览器删除，可在删除后 10 秒内撤销。`}
          </DialogDescription>
        </DialogHeader>
        <ul className='max-h-[42dvh] min-h-0 divide-y overflow-auto overscroll-contain rounded-xl border px-3'>
          {rows.map((row) => {
            const Icon = row.isOffline ? HardDrive : Cloud
            const date = new Date(row.updated_at || row.created_at)

            return (
              <li
                key={row.resume_id}
                className='flex items-center gap-3 py-2.5'
              >
                <Icon
                  className='size-4 shrink-0 text-muted-foreground'
                  aria-label={row.isOffline ? '本地' : '云端'}
                />
                <div className='min-w-0 flex-1'>
                  <p className='wrap-anywhere font-medium'>
                    {row.display_name || '未命名简历'}
                  </p>
                  <div className='mt-0.5 flex items-center gap-2 text-xs text-muted-foreground'>
                    <TemplateBadge binding={row.templateBinding} />
                    <time className='shrink-0 tabular-nums'>
                      {date.toLocaleString('zh-CN', {
                        month: 'numeric',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </time>
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
        <DialogFooter className='flex-row justify-end [&_button:enabled]:cursor-pointer'>
          <Button
            variant='outline'
            disabled={busy}
            onClick={() => setOpen(false)}
          >
            取消
          </Button>
          <Button
            variant='destructive'
            aria-busy={busy}
            disabled={busy || !rows.length}
            onClick={confirm}
          >
            {busy ? <Spinner aria-label='正在删除' /> : <Trash2 />}确认删除
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
