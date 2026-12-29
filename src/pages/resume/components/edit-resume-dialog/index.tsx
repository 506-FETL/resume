import useResumeListStore from '@/modules/resume/library/store'
import type { ResumeListUpdate } from '@/modules/resume/library/store/actions/resume-changes'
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
    if (!open) return

    return () => {
      originalRef.current = null
    }
  }, [open, resume.resume_id])

  useLayoutEffect(() => {
    if (!open || originalRef.current) return

    // 关闭后可能用同一个简历对象重开，每次打开都保留独立的编辑快照。
    originalRef.current = { ...resume }
    setLoading(false)
    setDisplayName(resume.display_name || '')
    setDescription(resume.description || '')
  }, [open, resume])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()

    const before = originalRef.current

    if (!before || loading) return

    setLoading(true)

    const generation = useResumeListStore.getState().libraryGeneration

    const isCurrent = () =>
      generation === useResumeListStore.getState().libraryGeneration &&
      originalRef.current === before

    try {
      let updated

      const name = displayName.trim()
      const text = description.trim()

      if (isOfflineResumeId(before.resume_id)) {
        const { updateOfflineResumeMeta } =
          await import('@/modules/resume/adapters/indexeddb/mutations')

        if (!isCurrent()) return

        updated = await updateOfflineResumeMeta(
          before.resume_id,
          {
            display_name: name || (before.display_name ? '未命名简历' : ''),
            description: text,
          },
          before,
        )
      } else {
        const { updateResumeLibraryMeta } =
          await import('@/modules/resume/adapters/supabase/library-events')

        if (!isCurrent()) return

        updated = await updateResumeLibraryMeta(
          before.resume_id,
          {
            display_name: name || null,
            description: text || null,
          },
          before,
        )
      }

      const library = useResumeListStore.getState()

      if (generation !== library.libraryGeneration) return

      if (updated) {
        const updates: ResumeListUpdate = {
          display_name: updated.display_name ?? '',
          description: updated.description ?? '',
          updated_at: updated.updated_at,
        }

        const closed = originalRef.current !== before

        if (closed) {
          const cached = library.libraryItems.find(
            (item) => item.resume_id === before.resume_id,
          )

          // 弹窗关闭后只有仍停在原版本的列表能接收旧回执。
          if (!before.updated_at || cached?.updated_at !== before.updated_at) {
            library.invalidateLibraryUpdate(
              before.resume_id,
              updates.updated_at,
            )

            return
          }
        }

        library.updateResume(before.resume_id, updates)

        if (!closed) toast.success('简历信息更新成功')
      }

      if (isCurrent()) onOpenChange(false)
    } catch (error: unknown) {
      if (isCurrent()) toast.error(getErrorMessage(error, '更新失败，请重试'))
    } finally {
      if (isCurrent()) setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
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
