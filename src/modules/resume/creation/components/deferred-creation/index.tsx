import { backgroundFailure } from '@/lib/diagnostics'
import { deferDialog } from '@/components/deferred-dialog'
import type { ComponentProps } from 'react'
import type CreateResumeCard from '../..'

type Props = ComponentProps<typeof CreateResumeCard>

type ControlledProps = Required<Pick<Props, 'open' | 'onOpenChange'>> &
  Pick<Props, 'entry' | 'hasResumes' | 'online' | 'returnFocusRef'>

const CreationDialog = deferDialog(() => {
  // 首次点击并行准备弹窗和内容，避免等外层挂载才发起内容请求。
  import('../creation-content').catch(backgroundFailure.script)

  return import('../..')
}, '创建简历')

export default function DeferredCreation(props: ControlledProps) {
  return (
    <CreationDialog open={props.open} onClose={() => props.onOpenChange(false)}>
      {(Create) => <Create {...props} hideTrigger />}
    </CreationDialog>
  )
}
