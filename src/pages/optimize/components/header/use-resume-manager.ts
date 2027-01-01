import { useResumePage } from '../../store/resume-options'
import { Cloud, FileCheck, FileText, HardDrive } from 'lucide-react'
import { useEffect, useState } from 'react'
import useUserStore from '@/modules/identity/store'
import useAtsStore, { useAtsReport } from '../../store'
import type { ResumeSource } from '../../store/picker-queries'

export function useResumeManager() {
  const selectedResumeId = useAtsStore((s) => s.selectedResumeId)
  const selectedType = useAtsStore((s) => s.selectedResumeType)
  const { option, report, loading, error, retry } = useAtsReport()
  const scored = !!report
  const userId = useUserStore((s) => s.currentUser?.id ?? null)
  const authReady = useUserStore((s) => s.authStatus !== 'unknown')
  const [open, setOpen] = useState(false)

  const online = useResumePage('online', userId, open && authReady)
  const offline = useResumePage('offline', userId, open && authReady)
  const pages = { online, offline }

  const selected =
    selectedType &&
    pages[selectedType].items.find(
      (item) => item.resume_id === selectedResumeId,
    )

  useEffect(() => {
    if (!open || !selected || loading || error || selected.report === undefined)
      return
    if (selected.report?.id !== report?.id) retry()
  }, [selected, open, loading, error, report, retry])

  const selectedOption = selected || option

  const ButtonIcon = !selectedResumeId
    ? FileText
    : scored
      ? FileCheck
      : selectedType === 'offline'
        ? HardDrive
        : Cloud

  const iconColorClass = !selectedResumeId
    ? 'text-muted-foreground'
    : scored
      ? 'text-green-600'
      : selectedType === 'offline'
        ? 'text-amber-600'
        : 'text-blue-600'

  const selectedName =
    selectedOption?.resume_id === selectedResumeId
      ? selectedOption?.display_name || '未命名简历'
      : selectedResumeId
        ? '已选择简历'
        : '选择简历'

  const handleSelect = (id: string, source: ResumeSource) => {
    useAtsStore.getState().setSelectedResume(id, source)
    setOpen(false)
  }

  return {
    pages,
    authReady,
    loadMore: (source: ResumeSource) => pages[source].more(),
    open,
    setOpen,
    userId,
    selectedResumeName: selectedName,
    selectedResumeId,
    ButtonIcon,
    iconColorClass,
    handleSelect,
  }
}
