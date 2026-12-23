import { Cloud, HardDrive, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Spinner } from '@/components/ui/spinner'
import { useDeletionConfirmation } from '../../hooks/use-deletion-confirmation'
import type { LibrarySelection } from '../../hooks/use-library-selection'
import TemplateBadge from '../template-badge'

export default function DeleteSelectionDialog({
  state,
}: {
  state: LibrarySelection
}) {
  const { open, setOpen, busy, confirm, restoreFocus, rows } = state
  const local = rows.filter((item) => item.isOffline).length
  const cloud = rows.length - local

  const { targets, consequence, failed, retry } = useDeletionConfirmation(
    open,
    rows,
  )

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
              `${cloud} 份云端简历将永久删除，无法恢复。${consequence}`}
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
            variant={failed ? 'outline' : 'destructive'}
            aria-busy={busy || (!targets && !failed)}
            disabled={busy || !rows.length || (!targets && !failed)}
            onClick={() => (targets ? confirm(targets) : retry())}
          >
            {!failed && (busy ? <Spinner aria-label='正在删除' /> : <Trash2 />)}
            {failed ? '重新核对' : '确认删除'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
