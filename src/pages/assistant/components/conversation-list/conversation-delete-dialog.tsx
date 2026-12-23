import type { ConversationRemovalIntent } from '@/modules/assistant/contracts/history'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'

interface ConversationDeleteDialogProps {
  title: string
  intent: ConversationRemovalIntent | null
  onOpenChange: (open: boolean) => void
  onConfirm: () => void
  returnFocus: () => HTMLElement | null
}

export function ConversationDeleteDialog({
  title,
  intent,
  onOpenChange,
  onConfirm,
  returnFocus,
}: ConversationDeleteDialogProps) {
  return (
    <AlertDialog open={Boolean(intent)} onOpenChange={onOpenChange}>
      <AlertDialogContent
        size='sm'
        className='max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] overflow-y-auto wrap-anywhere'
        onCloseAutoFocus={(event) => {
          const target = returnFocus()

          if (target?.isConnected) {
            event.preventDefault()
            target.focus({ preventScroll: true })
          }
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>
            {intent?.removing ? '继续删除该会话？' : '确认删除该会话？'}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {intent &&
              `「${title}」中的 ${intent.messageCount} 条消息和 ${intent.attachmentCount} 份附件将被永久删除，无法恢复。引用的职业档案会保留。`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>取消</AlertDialogCancel>
          <AlertDialogAction
            className='bg-destructive text-destructive-foreground hover:bg-destructive/90'
            onClick={onConfirm}
          >
            {intent?.removing ? '继续删除' : '删除'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
