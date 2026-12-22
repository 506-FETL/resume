import type { FormEvent } from 'react'
import type { VersionMetadataDraft } from '../../types'
import { restoreDialogFocus } from '@/lib/a11y/dialog-focus'
import { Save } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import useHistoryStore from '../../store'
import { applyMetadataDraftPatch, createMetadataDraft } from '../../utils'
import VersionTagInput from '../shared/tag-input'

const EMPTY_DRAFT = createMetadataDraft()

interface SaveVersionDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  returnFocusTo?: HTMLElement | null
  onSaved?: (versionId: number) => void
}

export default function SaveVersionDialog({
  open,
  onOpenChange,
  onSaved,
  returnFocusTo,
}: SaveVersionDialogProps) {
  const savingCurrent = useHistoryStore((s) => s.savingCurrent)
  const { saveCurrentVersion } = useHistoryStore.getState()
  const [draft, setDraft] = useState<VersionMetadataDraft>(EMPTY_DRAFT)

  const handleClose = () => {
    if (!savingCurrent) onOpenChange(false)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    const created = await saveCurrentVersion(draft)

    if (!created) return

    onSaved?.(created.id)
    onOpenChange(false)
  }

  const onChange = (patch: Partial<VersionMetadataDraft>) => {
    setDraft((current) => applyMetadataDraftPatch(current, patch))
  }

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && handleClose()}>
      <DialogContent
        className='max-h-[calc(100dvh-2rem)] overflow-y-auto'
        onCloseAutoFocus={(event) => {
          restoreDialogFocus(
            event,
            returnFocusTo?.isConnected
              ? returnFocusTo
              : document.querySelector<HTMLButtonElement>(
                  '[data-history-entry="current"]',
                ),
          )

          if (!open) setDraft(EMPTY_DRAFT)
        }}
      >
        <DialogHeader>
          <DialogTitle>保存当前版本</DialogTitle>
          <DialogDescription className='sr-only'>
            填写版本信息并保存当前简历。
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className='grid gap-6'>
          <FieldGroup className='gap-4'>
            <Field>
              <FieldLabel htmlFor='version-name'>版本名称</FieldLabel>
              <Input
                id='version-name'
                value={draft.versionName}
                placeholder='留空则使用版本号'
                maxLength={60}
                onChange={(event) =>
                  onChange({ versionName: event.target.value })
                }
              />
            </Field>

            <Field>
              <FieldLabel htmlFor='milestone-name'>重点标记</FieldLabel>
              <Input
                id='milestone-name'
                value={draft.milestoneName}
                placeholder='如春招终稿'
                maxLength={40}
                onChange={(event) =>
                  onChange({ milestoneName: event.target.value })
                }
              />
            </Field>

            <Field>
              <FieldLabel htmlFor='version-description'>版本说明</FieldLabel>
              <Textarea
                id='version-description'
                value={draft.description}
                placeholder='记录这次改动'
                rows={4}
                maxLength={240}
                onChange={(event) =>
                  onChange({ description: event.target.value })
                }
              />
              <FieldDescription>
                {draft.description.length}
                /240
              </FieldDescription>
            </Field>

            <Field>
              <FieldLabel htmlFor='version-tags'>标签</FieldLabel>
              <VersionTagInput
                value={draft.tags}
                onChange={(tags) => onChange({ tags })}
              />
            </Field>
          </FieldGroup>

          <DialogFooter>
            <Button
              type='button'
              variant='outline'
              onClick={handleClose}
              disabled={savingCurrent}
            >
              取消
            </Button>
            <Button type='submit' disabled={savingCurrent}>
              <Save data-icon='inline-start' />
              {savingCurrent ? '保存中...' : '保存为新版本'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export { SaveVersionDialog }
