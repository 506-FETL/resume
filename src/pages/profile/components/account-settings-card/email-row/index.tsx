import { CircleCheck } from 'lucide-react'
import { LoginRow } from '@/modules/identity/ui/profile/profile-layout'
import { EditableField } from '../../editable-field'

export function EmailRow({
  email,
  verified,
}: {
  email: string
  verified: boolean
}) {
  return (
    <EditableField field='email' value={email}>
      {(trigger) => (
        <LoginRow label='登录邮箱' action={trigger}>
          <span className='min-w-0'>{email || '未设置'}</span>
          {email &&
            (verified ? (
              <span className='inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400'>
                <CircleCheck className='size-3.5' aria-hidden />
                已验证
              </span>
            ) : (
              <span className='text-xs text-amber-700 dark:text-amber-400'>
                未验证
              </span>
            ))}
        </LoginRow>
      )}
    </EditableField>
  )
}
