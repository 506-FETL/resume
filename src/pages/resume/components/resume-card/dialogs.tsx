import type { EditAction } from './index'
import { toast } from 'sonner'
import { deleteLibraryResumes } from '@/modules/resume/flows/delete-library-resumes'
import type { ResumePreviewRequest } from '@/modules/template/flows/preview/preview-types'
import type { ResumeItem } from '@/modules/resume/library/store/items/item'
import useResumeListStore from '@/modules/resume/library/store'
import DeleteResumeDialog from '../delete-resume-dialog'
import EditResumeDialog from '../edit-resume-dialog'
import PreviewDialog from './preview-dialog'

export type CardAction = '放大预览' | '删除简历'

type DialogProps = {
  resume: ResumeItem
  open: boolean
  onOpenChange: (open: boolean) => void
} & (
  | { action: '编辑信息'; onCloseAutoFocus: (event: Event) => void }
  | {
      action: CardAction
      generation: number
      request: ResumePreviewRequest
      edit: EditAction
      onDeletedClose?: () => void
    }
)

export default function CardDialogs(props: DialogProps) {
  const { resume, open, onOpenChange } = props
  const control = { open, onOpenChange }

  if (props.action === '编辑信息')
    return (
      <EditResumeDialog
        {...control}
        resume={resume}
        onCloseAutoFocus={props.onCloseAutoFocus}
      />
    )

  const { action, generation, request, edit, onDeletedClose } = props
  const name = resume.display_name || '未命名简历'

  if (action === '放大预览')
    return (
      <PreviewDialog {...control} name={name} request={request} edit={edit} />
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
