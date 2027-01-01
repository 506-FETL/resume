import { History } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/components/ui/empty'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import useCurrentResumeStore from '@/modules/resume/store/current'
import useAssistantStore from '@/modules/assistant/store'

export default function VersionTimeline() {
  const previewResumeId = useAssistantStore((s) => s.previewResumeId)
  const setCurrentResume = useCurrentResumeStore((s) => s.setCurrentResume)
  const navigate = useNavigate()

  const isOfflineResume = isOfflineResumeId(previewResumeId ?? undefined)

  const openHistory = () => {
    if (previewResumeId) setCurrentResume(previewResumeId)

    navigate('/history')
  }

  return (
    <div className='flex h-full min-h-0 items-center justify-center p-6'>
      <Empty>
        <EmptyHeader>
          <EmptyTitle>
            {isOfflineResume ? '本地简历暂无历史版本' : '版本已更新'}
          </EmptyTitle>
          {isOfflineResume && (
            <EmptyDescription>
              同步到云端后，才能保存、对比或恢复历史版本。
            </EmptyDescription>
          )}
        </EmptyHeader>
        <EmptyContent>
          <Button onClick={openHistory} disabled={isOfflineResume}>
            <History data-icon='inline-start' />
            打开历史版本
          </Button>
        </EmptyContent>
      </Empty>
    </div>
  )
}
