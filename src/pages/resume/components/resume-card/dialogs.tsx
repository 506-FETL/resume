import { toast } from 'sonner'
import { deleteLibraryResumes } from '@/flows/resume/delete-library-resumes'
import type { ResumePreviewRequest } from '@/flows/template/preview/preview-types'
import type { ResumeItem } from '@/store/resume-library/items/item'
import useResumeListStore from '@/store/resume-library'
import DeleteResumeDialog from '../delete-resume-dialog'
import EditResumeDialog from '../edit-resume-dialog'
import PreviewDialog from './preview-dialog'

export type CardAction = '放大预览' | '编辑信息' | '删除简历'

export default function CardDialogs({
  action,
  generation,
  resume,
  request,
  onEdit,
  onDeletedClose,
  open,
  onOpenChange,
}: {
  action: CardAction
  generation: number
  resume: ResumeItem
  request: ResumePreviewRequest
  onEdit: () => void
  onDeletedClose?: () => void
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const name = resume.display_name || '未命名简历'
  const control = { open, onOpenChange }

  if (action === '放大预览')
    return (
      <PreviewDialog
        {...control}
        name={name}
        request={request}
        onEdit={onEdit}
      />
    )

  if (action === '编辑信息')
    return (
      <EditResumeDialog
        {...control}
        resume={resume}
        onSuccess={(updates) =>
          useResumeListStore.getState().updateResume(resume.resume_id, updates)
        }
      />
    )

  return (
    <DeleteResumeDialog
      {...control}
      resume={resume}
      resumeName={name}
      onConfirm={(targets) => {
        if (generation !== useResumeListStore.getState().libraryGeneration)
          toast.error('登录状态已变更，请重新选择简历')
        else
          deleteLibraryResumes(targets, true).catch(() =>
            toast.error('删除结果无法确认，请刷新后核对'),
          )

        onOpenChange(false)
      }}
      onDeletedClose={onDeletedClose}
    />
  )
}
