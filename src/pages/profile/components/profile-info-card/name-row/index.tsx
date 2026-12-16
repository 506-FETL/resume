import { EditableField } from '../../editable-field'
import { ProfileAvatar } from '../../profile-avatar'

export function NameRow({ fullName }: { fullName: string }) {
  return (
    <EditableField field='name' value={fullName}>
      {(trigger) => (
        <div className='flex items-center gap-4 pr-3 @min-[780px]/profile:pr-0'>
          <ProfileAvatar />
          <div className='flex min-w-0 items-center gap-1'>
            <span
              title={fullName || undefined}
              className='line-clamp-2 min-w-0 text-[22px] font-semibold leading-snug tracking-tight [overflow-wrap:anywhere]'
            >
              {fullName || '未设置用户名'}
            </span>
            {trigger}
          </div>
        </div>
      )}
    </EditableField>
  )
}
