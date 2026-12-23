import type { ResumeDeletionTarget } from '@/modules/resume/contracts/deletion'
import { deleteLibraryResumes } from '@/flows/resume/delete-library-resumes'
import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react'
import type { ResumeItem } from '@/store/resume-library/items/item'
import useResumeListStore from '@/store/resume-library'
import { toast } from 'sonner'

type Selection = Pick<
  ResumeItem,
  | 'resume_id'
  | 'display_name'
  | 'isOffline'
  | 'created_at'
  | 'updated_at'
  | 'templateBinding'
  | 'derived_status'
  | 'parent_resume_id'
>

export function useLibrarySelection(results: RefObject<HTMLDivElement | null>) {
  const generation = useResumeListStore((s) => s.libraryGeneration)
  const query = useResumeListStore((s) => s.libraryQuery)
  const filter = useResumeListStore((s) => s.filterMode)
  const syncing = useResumeListStore((s) => s.syncingIds)

  const [selection, setSelection] = useState<Map<string, Selection> | null>(
    null,
  )

  const [rows, setRows] = useState<Selection[]>([])
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const deleteRef = useRef<HTMLButtonElement>(null)
  const submittedRef = useRef(false)

  useLayoutEffect(() => {
    setRows((previous) => (previous.length ? [] : previous))
    setSelection(null)
    setOpen(false)
    setBusy(false)
  }, [generation, query, filter])

  const toggle = useCallback((items: ResumeItem[], checked: boolean) => {
    setSelection((previous) => {
      if (!previous) return null

      const next = new Map(previous)

      for (const {
        resume_id,
        display_name,
        isOffline,
        created_at,
        updated_at,
        templateBinding,
        derived_status,
        parent_resume_id,
      } of items) {
        if (checked)
          next.set(resume_id, {
            resume_id,
            display_name,
            isOffline,
            created_at,
            updated_at,
            templateBinding,
            derived_status,
            parent_resume_id,
          })
        else next.delete(resume_id)
      }

      return next
    })
  }, [])

  async function confirm(targets: ResumeDeletionTarget[]) {
    const store = useResumeListStore.getState()

    if (!open || !rows.length || busy || generation !== store.libraryGeneration)
      return

    setBusy(true)

    try {
      const { unknown, busy: blocked } = await deleteLibraryResumes(targets)

      if (generation !== useResumeListStore.getState().libraryGeneration) return

      // 已变化的版本需要重新选择，未知结果只允许带原修订核对。
      const pending = new Set([...unknown, ...blocked])

      const retry = new Map(
        rows
          .filter((item) => pending.has(item.resume_id))
          .map((item) => [item.resume_id, item]),
      )

      submittedRef.current = true
      setOpen(false)
      setSelection(retry.size ? retry : null)
    } catch {
      toast.error('删除结果无法确认，请刷新后核对')
    } finally {
      if (generation === useResumeListStore.getState().libraryGeneration)
        setBusy(false)
    }
  }

  return {
    selection,
    rows,
    toggle,
    deleteRef,
    busy,
    open,
    syncing,
    confirm,
    toggleMode: () => setSelection(selection ? null : new Map()),
    setOpen: (value: boolean) => {
      if (busy) return

      if (value) setRows(Array.from(selection?.values() ?? []))

      submittedRef.current = false
      setOpen(value)
    },
    restoreFocus: () => {
      const target = submittedRef.current ? results.current : deleteRef.current

      setRows([])
      target?.focus({ preventScroll: true })
    },
  }
}

export type LibrarySelection = ReturnType<typeof useLibrarySelection>
