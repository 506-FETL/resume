import { Mail } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { updateProfile } from '@/lib/supabase/user'
import { EditableField } from '../../editable-field'

interface EmailRowProps {
  initialEmail: string
}

export function EmailRow({ initialEmail }: EmailRowProps) {
  const [email, setEmail] = useState(initialEmail)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setEmail(initialEmail)
  }, [initialEmail])

  const updateEmail = async () => {
    if (!email.trim()) {
      toast.error('邮箱地址不能为空')

      return
    }

    if (!/^[^\s@]+@[^\s@][^\s.@]*\.[^\s@]+$/.test(email)) {
      toast.error('请输入有效的邮箱地址')

      return
    }

    if (email === initialEmail) {
      setEditing(false)

      return
    }

    setSaving(true)

    try {
      await updateProfile({ email })
      toast.success('邮箱更新请求已发送，请查收验证邮件')
      setEditing(false)
    } catch {
      toast.error('邮箱更新失败，请稍后重试')
    } finally {
      setSaving(false)
    }
  }

  return (
    <EditableField
      id='email'
      label='邮箱地址'
      icon={<Mail className='size-4 shrink-0' />}
      type='email'
      value={editing ? email : initialEmail}
      isEditing={editing}
      isSaving={saving}
      onValueChange={setEmail}
      onEdit={() => {
        setEmail(initialEmail)
        setEditing(true)
      }}
      onSave={updateEmail}
      onCancel={() => {
        setEmail(initialEmail)
        setEditing(false)
      }}
    />
  )
}
