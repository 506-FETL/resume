import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import type { CreationProgress } from '@/modules/resume/creation/contracts/creation'

const messages = {
  submitted: '上次创建结果待核实。',
  binding: '简历已创建，岗位关联待核实。',
  cleanup: '简历已创建，待清理本机草稿。',
} as const

export function CreationRecovery({
  progress,
  onEnd,
  showStatus = true,
}: {
  progress?: CreationProgress
  onEnd: () => Promise<void>
  showStatus?: boolean
}) {
  return (
    <div className='flex shrink-0 flex-wrap items-center gap-x-2 text-xs text-muted-foreground'>
      {showStatus && (
        <span role='status'>{messages[progress?.phase ?? 'submitted']}</span>
      )}
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button type='button' size='sm' variant='link' className='px-0'>
            结束本次创建
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>结束本次创建？</AlertDialogTitle>
            <AlertDialogDescription>
              保留本机草稿，不会删除已保存的简历或更改岗位关联。再次创建会另存一份，请先到简历库核对。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>继续核实</AlertDialogCancel>
            <AlertDialogAction onClick={onEnd}>结束本次创建</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
