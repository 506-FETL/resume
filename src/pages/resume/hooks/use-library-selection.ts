import type { ResumeDeletionTarget } from '@/modules/resume/contracts/deletion'
import { deleteLibraryResumes } from '@/modules/resume/flows/delete-library-resumes'
import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react'
import type { ResumeItem } from '@/modules/resume/library/store/items/item'
import useResumeListStore from '@/modules/resume/library/store'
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

export function useLibrarySelection(
  results: RefObject<HTMLDivElement | null>,
  complete?: ReadonlySet<string>,
) {
  const removed = useResumeListStore((s) => s.removedLocalIds)
  const query = useResumeListStore((s) => s.libraryQuery)
  const filter = useResumeListStore((s) => s.filterMode)
  const syncing = useResumeListStore((s) => s.syncingIds)

  const [selection, setSelection] = useState<Map<string, Selection> | null>(
    null,
  )

  const deletable = selection
    ? [...selection.values()].filter((item) => !syncing.has(item.resume_id))
    : []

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
  }, [query, filter])

  // 翻页、筛选或搜索都可能隐藏仍存在的稿件。只有完整的整库结果能证明缺失。
  useLayoutEffect(() => {
    if (!selection?.size) return

    const missing = (id: string) =>
      removed?.has(id) || (complete && !complete.has(id))

    setSelection((current) => {
      if (!current) return current

      const next = new Map(current)

      for (const id of current.keys()) if (missing(id)) next.delete(id)

      return next.size === current.size ? current : next
    })

    if (rows.some((row) => missing(row.resume_id))) {
      submittedRef.current = true
      setOpen(false)
    }
  }, [removed, complete, rows, selection?.size])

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
    if (!open || !rows.length || busy) return

    setBusy(true)

    try {
      const { unknown, busy: blocked } = await deleteLibraryResumes(targets)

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
      setBusy(false)
    }
  }

  return {
    selection,
    deletable,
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

      if (value) setRows(deletable)

      submittedRef.current = false
      setOpen(value)
    },
    restoreFocus: () => {
      const target =
        submittedRef.current || !deleteRef.current?.isConnected
          ? results.current
          : deleteRef.current

      setRows([])
      target?.focus({ preventScroll: true })
    },
  }
}

export type LibrarySelection = ReturnType<typeof useLibrarySelection>
