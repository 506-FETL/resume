import type { ResumeHistoryVersionListItem } from '@/modules/resume/contracts/history'
import { useRef, useState } from 'react'
import { restoreDialogFocus } from '@/lib/a11y/dialog-focus'
import { PencilLine } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogTitle,
  DialogHeader,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { createDeferredComponent } from '@/components/deferred-content'
import { FormSkeleton } from '@/components/loading-skeleton'
import { useHistoryDialogMotion } from '../../../hooks/use-history-dialog-motion'
import { loadComponent } from '@/lib/loading/load-component'
import {
  applyMetadataDraftPatch,
  createMetadataDraft,
  isMetadataDraftDirty,
} from '../../../utils'
import useHistoryStore from '../../../store'
import DetailDiscardDialog from '../discard-dialog'

const VersionMetadataFields = createDeferredComponent(
  loadComponent(
    () => import('../../shared/version-metadata-fields'),
    'VersionMetadataFields',
  ),
  '版本编辑表单',
  <FormSkeleton rows={5} label='正在加载版本编辑表单' className='px-0' />,
  { wrapFallback: false },
)

export default function EditVersion({
  version,
}: {
  version: ResumeHistoryVersionListItem
}) {
  const [open, setOpen] = useState(false)
  const [discard, setDiscard] = useState(false)
  const [original, setOriginal] = useState(version)
  const [draft, setDraft] = useState(() => createMetadataDraft(version))
  const saving = useHistoryStore((s) => s.savingMetadata)
  const motion = useHistoryDialogMotion()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const dirty = isMetadataDraftDirty(draft, original)

  function changeOpen(next: boolean) {
    if (saving) return
    if (!next && dirty) {
      setDiscard(true)

      return
    }

    if (next) {
      setOriginal(version)
      setDraft(createMetadataDraft(version))
    }

    setOpen(next)
  }

  async function submit() {
    if (!dirty || saving) return

    const updated = await useHistoryStore
      .getState()
      .updateVersionMetadata(original, draft)

    if (updated) setOpen(false)
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button
          ref={triggerRef}
          variant='ghost'
          size='icon-sm'
          className='shrink-0 text-muted-foreground hover:bg-background'
          aria-label='编辑信息'
          title='编辑版本信息'
        >
          <PencilLine />
        </Button>
      </DialogTrigger>
      <DialogContent
        onCloseAutoFocus={(event) =>
          restoreDialogFocus(event, triggerRef.current)
        }
        className={`${motion.contentClassName} flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg`}
        overlayClassName={motion.overlayClassName}
      >
        <style>{motion.styles}</style>
        <DialogHeader className='shrink-0 px-6 pt-5 pb-4 text-left'>
          <DialogTitle>
            编辑版本信息{' '}
            <span className='ml-1 text-sm text-muted-foreground'>
              V{original.version_no}
            </span>
          </DialogTitle>
          <DialogDescription className='sr-only'>
            只修改版本信息，简历正文保持不变。
          </DialogDescription>
        </DialogHeader>
        <form
          id='history-edit-form'
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
          className='scrollbar-thin-subtle min-h-0 overflow-auto overscroll-contain px-6 pt-2 pb-5'
        >
          <fieldset disabled={saving}>
            <VersionMetadataFields
              draft={draft}
              onChange={(patch) =>
                setDraft((prev) => applyMetadataDraftPatch(prev, patch))
              }
            />
          </fieldset>
        </form>
        <DialogFooter className='m-0 shrink-0 flex-row justify-end gap-2 border-t px-6 py-4'>
          <Button
            variant='outline'
            onClick={() => changeOpen(false)}
            disabled={saving}
          >
            取消
          </Button>
          <Button
            type='submit'
            form='history-edit-form'
            aria-busy={saving}
            disabled={saving || !dirty}
          >
            {saving ? '保存中…' : '保存修改'}
          </Button>
        </DialogFooter>
        <DetailDiscardDialog
          open={discard}
          onCancel={() => setDiscard(false)}
          onConfirm={() => {
            setDiscard(false)
            setOpen(false)
          }}
        />
      </DialogContent>
    </Dialog>
  )
}
