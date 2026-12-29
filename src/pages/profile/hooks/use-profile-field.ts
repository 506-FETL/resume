import { useLayoutEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  beginProfileEdit,
  isCurrentProfileEdit,
  updateProfile,
} from '@/modules/identity/adapters/profile-service'
import type { ProfileField } from '../types'

export function useProfileField(field: ProfileField, value: string) {
  const isEmail = field === 'email'
  const label = isEmail ? '邮箱地址' : '用户名'
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const intentRef = useRef<ReturnType<typeof beginProfileEdit>>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const wasEditingRef = useRef(false)

  useLayoutEffect(() => {
    if (editing) inputRef.current?.focus({ preventScroll: true })
    else if (wasEditingRef.current)
      triggerRef.current?.focus({ preventScroll: true })

    wasEditingRef.current = editing
  }, [editing])

  const changeOpen = (open: boolean) => {
    if (saving) return
    if (open) {
      const edit = beginProfileEdit(isEmail ? 'email' : 'full_name')

      if (!edit || (edit.expected ?? '') !== value) return

      intentRef.current = edit
      setDraft(value)
      setError('')
    }

    setEditing(open)
  }

  const save = async () => {
    const edit = intentRef.current

    if (saving || !editing || !edit || !isCurrentProfileEdit(edit)) return

    const next = draft.trim()

    if (!next || (isEmail && !/^[^\s@]+@[^\s@.]+\.[^\s@]+$/.test(next))) {
      setError(next ? '请输入有效的邮箱地址' : label + '不能为空')
      inputRef.current?.focus()

      return
    }

    if (next === value) {
      setEditing(false)

      return
    }

    setSaving(true)
    setError('')

    try {
      await updateProfile(edit, next)

      if (!isCurrentProfileEdit(edit)) return

      toast.success(
        isEmail ? '请查收验证邮件，按邮件提示完成更换' : '用户名已更新',
      )

      setEditing(false)
    } catch {
      if (!isCurrentProfileEdit(edit)) return

      setError(
        isEmail
          ? '邮箱更换未确认，请刷新后核对'
          : '用户名保存未确认，请刷新后核对',
      )

      inputRef.current?.focus()
    } finally {
      setSaving(false)
    }
  }

  const changeDraft = (next: string) => {
    setDraft(next)
    setError('')
  }

  return {
    editing,
    saving,
    error,
    label,
    draft,
    changeDraft,
    changeOpen,
    save,
    inputRef,
    triggerRef,
  }
}
