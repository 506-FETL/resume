import type {
  JobApplication,
  TrackerActivity,
} from '@/modules/tracker/contracts/jobs'
import type { TimelineNoteCommand } from '@/modules/tracker/contracts/commands'
import {
  canEditNote,
  describeTrackerActivity,
} from '@/modules/tracker/domain/process/activities'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { isTrackerAccountScopeError } from '@/store/tracker/account-scope'
import useTrackerStore from '../../../store'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'

export function useActivityTimeline(job: JobApplication) {
  const changeNotes = useTrackerStore((state) => state.changeNotes)
  const reduce = useReducedMotion()
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)

  const [pendingDeleteActivity, setPendingDeleteActivity] =
    useState<TrackerActivity | null>(null)

  const [deleteOpen, setDeleteOpen] = useState(false)
  const [editing, setEditing] = useState<TrackerActivity | null>(null)
  const editingId = editing?.id ?? null
  const [editDraft, setEditDraft] = useState('')
  const [selectMode, setSelectMode] = useState(false)

  const [selectedIds, setSelectedIds] = useState<Map<string, string>>(
    () => new Map(),
  )

  const [pendingBatchDelete, setPendingBatchDelete] = useState(false)
  const [batchDeleteCount, setBatchDeleteCount] = useState(0)
  const sectionRef = useRef<HTMLElement>(null)
  const deleteTriggerRef = useRef<HTMLButtonElement>(null)
  const deletingConfirmedRef = useRef(false)

  // 最新在上
  const sorted = useMemo(
    () =>
      job.activities
        .map(describeTrackerActivity)
        .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()),
    [job.activities],
  )

  const notes = useMemo(
    () =>
      new Map(sorted.filter(canEditNote).map((note) => [note.id, note.label])),
    [sorted],
  )

  const layoutKey = useMemo(
    () =>
      sorted
        .map(
          (activity) =>
            `${activity.id}:${activity.label}:${activity.note ?? ''}`,
        )
        .join('|'),
    [sorted],
  )

  const persist = async (command: TimelineNoteCommand, successText: string) => {
    setSaving(true)

    try {
      await changeNotes(job.id, command)
      toast.success(successText)

      return true
    } catch (error) {
      if (!isTrackerAccountScopeError(error))
        toast.error('操作失败', { description: getTrackerErrorMessage(error) })

      return false
    } finally {
      setSaving(false)
    }
  }

  const handleAdd = async () => {
    if (!draft.trim() || saving) return

    const saved = await persist({ kind: 'add', text: draft }, '已添加记录')

    if (saved) setDraft('')

    return saved
  }

  const startEdit = (activity: TrackerActivity) => {
    if (!canEditNote(activity)) return

    setEditing(activity)
    setEditDraft(activity.label)
  }

  const cancelEdit = () => {
    setEditing(null)
    setEditDraft('')
  }

  const handleDelete = async () => {
    const note = pendingDeleteActivity

    if (!note || !canEditNote(note) || saving) return

    deletingConfirmedRef.current = true
    setDeleteOpen(false)

    const deleted = await persist(
      { kind: 'remove', notes: new Map([[note.id, note.label]]) },
      '已删除记录',
    )

    if (deleted && editingId === note.id) cancelEdit()
  }

  const handleEditSave = async () => {
    const text = editDraft.trim()

    if (!editing || saving) return
    if (!text) {
      toast.error('内容不能为空')

      return
    }

    if (
      editing.label === text ||
      (await persist(
        { kind: 'edit', id: editing.id, text, original: editing.label },
        '已更新记录',
      ))
    )
      cancelEdit()
  }

  const enterSelectMode = () => {
    cancelEdit()
    setSelectMode(true)
    setSelectedIds(new Map())
  }

  const exitSelectMode = () => {
    setSelectMode(false)
    setSelectedIds(new Map())
  }

  const toggleSelected = (id: string) => {
    const label = notes.get(id)

    if (label === undefined) return

    setSelectedIds((prev) => {
      const next = new Map(prev)

      if (next.has(id)) next.delete(id)
      else next.set(id, label)

      return next
    })
  }

  const allSelected =
    notes.size > 0 &&
    notes.size === selectedIds.size &&
    Array.from(notes.keys()).every((id) => selectedIds.has(id))

  const toggleSelectAll = () => {
    setSelectedIds(allSelected ? new Map() : new Map(notes))
  }

  const handleBatchDelete = async () => {
    if (saving || !selectedIds.size) return

    deletingConfirmedRef.current = true
    setPendingBatchDelete(false)

    if (
      await persist(
        { kind: 'remove', notes: selectedIds },
        `已删除 ${selectedIds.size} 条记录`,
      )
    )
      exitSelectMode()
  }

  const restoreDeleteFocus = (event: Event) => {
    event.preventDefault()

    const target =
      !deletingConfirmedRef.current && deleteTriggerRef.current?.isConnected
        ? deleteTriggerRef.current
        : sectionRef.current

    target?.focus({ preventScroll: true })
  }

  return {
    reduce,
    draft,
    setDraft,
    saving,
    pendingDeleteActivity,
    setPendingDeleteActivity,
    deleteOpen,
    setDeleteOpen,
    editingId,
    editDraft,
    setEditDraft,
    selectMode,
    selectedIds,
    pendingBatchDelete,
    setPendingBatchDelete,
    batchDeleteCount,
    setBatchDeleteCount,
    sectionRef,
    deleteTriggerRef,
    deletingConfirmedRef,
    sorted,
    notes,
    layoutKey,
    handleAdd,
    handleDelete,
    startEdit,
    cancelEdit,
    handleEditSave,
    enterSelectMode,
    exitSelectMode,
    toggleSelected,
    allSelected,
    toggleSelectAll,
    handleBatchDelete,
    restoreDeleteFocus,
  }
}
