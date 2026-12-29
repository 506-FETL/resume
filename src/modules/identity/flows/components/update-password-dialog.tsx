import { Lock } from 'lucide-react'
import { accountIdentity } from '@/modules/identity/adapters/account'
import React, { useCallback, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { changePassword } from '@/modules/identity/adapters/profile-service'
import { Spinner } from '@/components/ui/spinner'

export function UpdatePasswordDialog() {
  const ownerRef = useRef<ReturnType<typeof accountIdentity.getState>>(null)
  const [open, setOpen] = useState(false)
  const [oldPassword, setOldPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)

  const validatePassword = useCallback(() => {
    if (!oldPassword) {
      toast.error('请输入旧密码')

      return false
    }

    if (!newPassword) {
      toast.error('请输入新密码')

      return false
    }

    if (newPassword.length < 6) {
      toast.error('新密码至少需要 6 个字符')

      return false
    }

    if (newPassword === oldPassword) {
      toast.error('新密码不能与旧密码相同')

      return false
    }

    if (newPassword !== confirmPassword) {
      toast.error('两次输入的新密码不一致')

      return false
    }

    return true
  }, [oldPassword, newPassword, confirmPassword])

  const handleUpdatePassword = useCallback(async () => {
    const owner = ownerRef.current

    if (!owner || loading || !validatePassword()) return

    const current = () =>
      accountIdentity.getState().accountRevision === owner.accountRevision

    setLoading(true)

    try {
      const result = await changePassword(owner, oldPassword, newPassword)

      if (!current()) return

      if (result === 'missing-user') {
        toast.error('无法获取用户信息')

        return
      }
      if (result === 'incorrect-password') {
        toast.error('旧密码错误')

        return
      }

      toast.success('密码修改成功')
      setOpen(false)
      // 清空表单
      setOldPassword('')
      setNewPassword('')
      setConfirmPassword('')
    } catch {
      if (current()) toast.error('密码修改未确认，请核对登录状态后重试')
    } finally {
      setLoading(false)
    }
  }, [loading, validatePassword, oldPassword, newPassword])

  const changeOpen = (nextOpen: boolean) => {
    if (loading) return

    ownerRef.current = nextOpen ? accountIdentity.getState() : null

    if (nextOpen) {
      setOldPassword('')
      setNewPassword('')
      setConfirmPassword('')
    }

    setOpen(nextOpen)
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    handleUpdatePassword()
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button variant='outline' size='sm' className='text-[13px]'>
          修改密码
        </Button>
      </DialogTrigger>
      <DialogContent
        showCloseButton={!loading}
        className='max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md'
      >
        <DialogHeader>
          <DialogTitle className='flex items-center gap-2'>
            <Lock className='size-5' />
            修改密码
          </DialogTitle>
          <DialogDescription className='sr-only'>
            修改账户密码
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit}>
          <FieldGroup className='gap-4 py-4'>
            <Field>
              <FieldLabel htmlFor='old-password'>旧密码</FieldLabel>
              <Input
                id='old-password'
                autoComplete='current-password'
                type='password'
                placeholder='请输入旧密码'
                value={oldPassword}
                onChange={(e) => setOldPassword(e.target.value)}
                disabled={loading}
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor='new-password'>新密码</FieldLabel>
              <Input
                id='new-password'
                autoComplete='new-password'
                type='password'
                placeholder='至少 6 个字符'
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                disabled={loading}
                required
                minLength={6}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor='confirm-password'>确认新密码</FieldLabel>
              <Input
                id='confirm-password'
                autoComplete='new-password'
                type='password'
                placeholder='请再次输入新密码'
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                disabled={loading}
                required
                minLength={6}
              />
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button
              type='button'
              variant='outline'
              onClick={() => changeOpen(false)}
              disabled={loading}
            >
              取消
            </Button>
            <Button type='submit' aria-busy={loading} disabled={loading}>
              {loading && <Spinner data-icon='inline-start' />}
              确认修改
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
