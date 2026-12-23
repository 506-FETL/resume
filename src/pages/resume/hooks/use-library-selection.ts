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
      } of items) {
        if (checked)
          next.set(resume_id, {
            resume_id,
            display_name,
            isOffline,
            created_at,
            updated_at,
            templateBinding,
          })
        else next.delete(resume_id)
      }

      return next
    })
  }, [])

  async function confirm() {
    const store = useResumeListStore.getState()

    if (!selection?.size || busy || generation !== store.libraryGeneration)
      return

    setBusy(true)

    try {
      const failed = await deleteLibraryResumes([...selection.keys()])

      if (generation !== useResumeListStore.getState().libraryGeneration) return

      const retry = new Map(selection)

      for (const id of selection.keys())
        if (!failed.includes(id)) retry.delete(id)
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
