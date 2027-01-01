import useResumeListStore from '@/modules/resume/library/store'
import type { FormEvent } from 'react'
import type { ResumeListItem } from '@/modules/resume/contracts/catalog'
import { useLayoutEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import { getErrorMessage } from '@/utils/error'

interface EditResumeDialogProps {
  resume: Pick<
    ResumeListItem,
    'resume_id' | 'display_name' | 'description' | 'isOffline' | 'updated_at'
  >
  open: boolean
  onOpenChange: (open: boolean) => void
  onCloseAutoFocus?: (event: Event) => void
}

export default function EditResumeDialog({
  resume,
  open,
  onOpenChange,
  onCloseAutoFocus,
}: EditResumeDialogProps) {
  const [displayName, setDisplayName] = useState(resume.display_name || '')
  const [description, setDescription] = useState(resume.description || '')
  const [loading, setLoading] = useState(false)

  const originalRef = useRef<EditResumeDialogProps['resume'] | null>(null)

  useLayoutEffect(() => {
    if (!open) {
      originalRef.current = null

      return
    }
    if (originalRef.current?.resume_id === resume.resume_id) return

    originalRef.current = resume
    setDisplayName(resume.display_name || '')
    setDescription(resume.description || '')
  }, [open, resume])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()

    const before = originalRef.current

    if (!before || loading) return

    setLoading(true)

    try {
      const id = before.resume_id
      const name = displayName.trim()
      const text = description.trim()

      const updated = isOfflineResumeId(id)
        ? await (
            await import('@/modules/resume/adapters/indexeddb/mutations')
          ).updateOfflineResumeMeta(
            id,
            {
              display_name: name || (before.display_name ? '未命名简历' : ''),
              description: text,
            },
            before,
          )
        : await (
            await import('@/modules/resume/adapters/supabase/library-events')
          ).updateResumeLibraryMeta(
            id,
            {
              display_name: name || null,
              description: text || null,
            },
            before,
          )

      const library = useResumeListStore.getState()

      if (updated) {
        library.invalidateLibrary()
        toast.success('简历信息更新成功')
      }

      onOpenChange(false)
    } catch (error) {
      toast.error(getErrorMessage(error, '更新失败，请重试'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!loading) onOpenChange(next)
      }}
    >
      <DialogContent
        onCloseAutoFocus={onCloseAutoFocus}
        className='max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-125'
      >
        <DialogHeader>
          <DialogTitle>编辑简历信息</DialogTitle>
          <DialogDescription className='sr-only'>
            修改简历名称和描述。
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit}>
          <FieldGroup className='gap-4 py-4'>
            <Field>
              <FieldLabel htmlFor='display_name'>
                简历名称（
                {displayName.length}
                /50）
              </FieldLabel>
              <Input
                id='display_name'
                placeholder='例如：前端开发简历'
                value={displayName}
                readOnly={loading}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={50}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor='description'>
                简历描述(
                {description.length}
                /200)
              </FieldLabel>
              <Textarea
                id='description'
                placeholder='例如：前端岗位投递'
                value={description}
                readOnly={loading}
                onChange={(e) => setDescription(e.target.value)}
                rows={4}
                maxLength={200}
              />
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button
              type='button'
              variant='outline'
              onClick={() => onOpenChange(false)}
              disabled={loading}
            >
              取消
            </Button>
            <Button type='submit' disabled={loading}>
              {loading ? '保存中...' : '保存'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
