import { useShallow } from 'zustand/react/shallow'
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'

import { discardLibraryDraft } from '@/modules/resume/flows/delete-library-resumes'
import useResumeListStore from '@/store/resume-library'
import useJdVariantStore from '@/modules/optimization/flows/variants'

type RunningItem =
  | { parentResumeId: string; parentName: string; source: 'store' }
  | {
      parentResumeId: string
      parentName: string
      source: 'db'
      dbResumeId: string
    }

export function useDerivedTasks(
  open: boolean,
  onOpenChange: (next: boolean) => void,
  onRetryDraft: (parentResumeId: string, draftId: string) => void,
) {
  const {
    libraryGeneration,
    auxiliaryRevision,
    resumes,
    loading,
    loadError,
    loadPending,
    loadParents,
    libraryActive,
    libraryParents,
    libraryParentErrors,
  } = useResumeListStore(
    useShallow((s) => ({
      libraryGeneration: s.libraryGeneration,
      auxiliaryRevision: s.libraryAuxiliaryRevision,
      resumes: s.libraryActive ? s.libraryPendingItems : s.resumes,
      loading: s.libraryActive ? s.libraryPendingLoading : s.loading,
      loadError: s.libraryActive ? s.libraryPendingError : s.loadError,
      loadPending: s.libraryActive
        ? s.loadLibraryPendingItems
        : s.loadUnpagedResumes,
      loadParents: s.loadLibraryParents,
      libraryActive: s.libraryActive,
      libraryParents: s.libraryParents,
      libraryParentErrors: s.libraryParentErrors,
    })),
  )

  useEffect(() => {
    if (open) loadPending()
  }, [open, loadPending, auxiliaryRevision])

  const tasks = useJdVariantStore((s) => s.tasks)
  const clearTask = useJdVariantStore((s) => s.clearTask)
  const discardTask = useJdVariantStore((s) => s.discardTask)
  const runningTabRef = useRef<HTMLButtonElement>(null)
  const [pendingId, setPendingId] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !libraryActive) return

    const activeIds = Object.values(tasks)
      .filter((task) => task.phase === 'parsing' || task.phase === 'rewriting')
      .map((task) => task.parentResumeId)

    const storedIds = resumes.flatMap((resume) =>
      resume.derived_status === 'generating' && resume.parent_resume_id
        ? [resume.parent_resume_id]
        : [],
    )

    if (activeIds.length || storedIds.length)
      loadParents([...activeIds, ...storedIds])
  }, [open, libraryActive, resumes, tasks, loadParents, auxiliaryRevision])

  const runningItems = useMemo<RunningItem[]>(() => {
    const resumeNameById = new Map(
      [...Object.values(libraryActive ? libraryParents : {}), ...resumes]
        .filter((resume) => resume !== null)
        .map((resume) => [resume.resume_id, resume.display_name]),
    )

    function parentName(id: string) {
      if (resumeNameById.has(id)) return resumeNameById.get(id) || '未命名简历'
      if (!libraryActive) return '未命名简历'
      if (libraryParentErrors[id]) return '来源名称读取失败'
      if (libraryParents[id] === null) return '来源简历已删除'

      return '正在读取来源名称'
    }

    const storeRunning: RunningItem[] = Object.values(tasks)
      .filter((t) => t.phase === 'parsing' || t.phase === 'rewriting')
      .map((t) => ({
        parentResumeId: t.parentResumeId,
        parentName: parentName(t.parentResumeId),
        source: 'store',
      }))

    const storeParentIds = new Set(
      storeRunning.map((item) => item.parentResumeId),
    )

    const seen = new Set<string>()
    const dbRunning: RunningItem[] = []

    for (const r of resumes) {
      if (r.derived_status !== 'generating') continue

      const parentId = r.parent_resume_id ?? r.resume_id

      if (storeParentIds.has(r.parent_resume_id ?? '')) continue
      if (seen.has(parentId)) continue

      seen.add(parentId)

      dbRunning.push({
        parentResumeId: parentId,
        parentName: parentName(parentId),
        source: 'db',
        dbResumeId: r.resume_id,
      })
    }

    return [...storeRunning, ...dbRunning]
  }, [tasks, resumes, libraryActive, libraryParents, libraryParentErrors])

  const failed = useMemo(
    () => resumes.filter((r) => r.derived_status === 'failed'),
    [resumes],
  )

  const currentAccount = () =>
    libraryGeneration === useResumeListStore.getState().libraryGeneration

  const discard = async (id: string) => {
    const item = resumes.find((row) => row.resume_id === id)

    if (
      !item?.updated_at ||
      (item.derived_status !== 'generating' && item.derived_status !== 'failed')
    )
      throw new Error('草稿状态已改变，请刷新后重试')

    const target = {
      draftId: id,
      parentResumeId: item.parent_resume_id ?? null,
      revision: item.updated_at,
      status: item.derived_status,
    }

    await discardLibraryDraft(target)
  }

  const discardRunning = async (item: RunningItem) => {
    if (pendingId || !currentAccount()) return

    setPendingId(item.parentResumeId)

    try {
      if (item.source === 'db') await discard(item.dbResumeId)
      else await discardTask(item.parentResumeId)

      if (currentAccount()) toast.success('已丢弃草稿')
    } catch (error) {
      if (currentAccount())
        toast.error(error instanceof Error ? error.message : '丢弃失败，请重试')
    } finally {
      setPendingId(null)
    }
  }

  const handleFailedTask = async (
    id: string,
    retryParentId?: string | null,
  ) => {
    if (pendingId || !currentAccount()) return

    setPendingId(id)

    try {
      if (retryParentId) {
        const task = tasks[retryParentId]

        if (task?.phase === 'parsing' || task?.phase === 'rewriting') {
          toast.info('这份简历正在生成岗位版本，请完成后再重试。')

          return
        }

        if (task) clearTask(retryParentId)

        onRetryDraft(retryParentId, id)
        onOpenChange(false)
      } else {
        await discard(id)

        if (currentAccount()) toast.success('已丢弃草稿')
      }
    } catch (error) {
      if (currentAccount())
        toast.error(error instanceof Error ? error.message : '操作失败，请重试')
    } finally {
      setPendingId(null)
    }
  }

  return {
    resumes,
    loading,
    loadError,
    loadPending,
    runningTabRef,
    pendingId,
    runningItems,
    parentErrors: libraryActive ? libraryParentErrors : {},
    loadParents,
    failed,
    tasks,
    discardRunning,
    handleFailedTask,
  }
}
