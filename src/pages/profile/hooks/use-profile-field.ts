import { useLayoutEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { authErrorMessage } from '@/modules/identity/adapters/auth-error'
import { updateProfile } from '@/modules/identity/adapters/profile-service'
import type { ProfileField } from '../types'

export function useProfileField(field: ProfileField, value: string) {
  const isEmail = field === 'email'
  const label = isEmail ? '邮箱地址' : '用户名'
  const [original, setOriginal] = useState<string | null>(null)
  const editing = original !== null
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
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
      setDraft(value)
      setError('')
    }

    setOriginal(open ? value : null)
  }

  const save = async () => {
    if (saving || !editing) return

    const next = draft.trim()

    if (!next || (isEmail && !/^[^\s@]+@[^\s@.]+\.[^\s@]+$/.test(next))) {
      setError(next ? '请输入有效的邮箱地址' : label + '不能为空')
      inputRef.current?.focus()

      return
    }

    if (next === value) {
      setOriginal(null)

      return
    }

    if (original !== value) {
      setError(label + '已变化，请重新打开后编辑')

      return
    }

    setSaving(true)
    setError('')

    try {
      const result = await updateProfile(isEmail ? 'email' : 'full_name', next)

      toast.success(
        result === 'pending'
          ? '请查收验证邮件，按邮件提示完成更换'
          : label + '已更新',
      )

      setOriginal(null)
    } catch (reason) {
      setError(
        authErrorMessage(
          reason,
          isEmail
            ? '邮箱更换未确认，请刷新后核对'
            : '用户名保存未确认，请刷新后核对',
        ),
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
