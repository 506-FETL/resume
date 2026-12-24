import { Copy, Mail, Pencil, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { TrackerContact } from '@/modules/tracker/contracts/jobs'
import { ContactAvatar, ContactAvatarPicker } from '../contact-avatar'
import { contactAvatar, contactEqual } from '../utils'

interface Props {
  contact: TrackerContact
  baseline?: TrackerContact
  saving: boolean
  onChange: (id: string, patch: Partial<TrackerContact>) => void
  onSave: (id: string) => Promise<boolean | undefined>
  onCancel: () => void
  onDelete: (trigger: HTMLButtonElement) => void
}

const fields = [
  ['name', '姓名'],
  ['role', '角色'],
  ['channel', '联系方式'],
  ['note', '备注'],
] as const

export function ContactRow({
  contact,
  baseline,
  saving,
  onChange,
  onSave,
  onCancel,
  onDelete,
}: Props) {
  const [editing, setEditing] = useState(!baseline)
  const focusEditRef = useRef(false)
  const dirty = !contactEqual(contact, baseline)
  const avatar = contactAvatar(contact)

  function finish() {
    focusEditRef.current = true
    setEditing(false)
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(contact.channel)
      toast.success('已复制联系方式')
    } catch {
      toast.error('复制失败，请手动复制')
    }
  }

  if (editing)
    return (
      <div className='space-y-3'>
        <ContactAvatarPicker
          value={avatar}
          disabled={saving}
          onChange={(value) => onChange(contact.id, { avatar: value })}
        />
        {fields.map(([name, label]) => (
          <label key={name} className='flex min-w-0 flex-col gap-1'>
            <span className='text-xs text-muted-foreground'>{label}</span>
            <Input
              autoFocus={name === 'name'}
              value={contact[name]}
              className='h-8'
              disabled={saving}
              onChange={(event) =>
                onChange(contact.id, { [name]: event.target.value })
              }
            />
          </label>
        ))}
        <div className='flex flex-wrap items-center gap-1'>
          {baseline && (
            <Button
              variant='ghost'
              size='icon-sm'
              className='mr-auto text-destructive hover:bg-destructive/10 hover:text-destructive'
              aria-label='删除联系人'
              disabled={saving}
              onClick={(event) => onDelete(event.currentTarget)}
            >
              <Trash2 className='size-4' />
            </Button>
          )}
          <Button
            variant='ghost'
            size='sm'
            disabled={saving}
            onClick={() => {
              onCancel()
              finish()
            }}
          >
            取消
          </Button>
          <Button
            size='sm'
            disabled={
              saving || !dirty || !fields.some(([name]) => contact[name].trim())
            }
            onClick={async () => {
              if (await onSave(contact.id)) finish()
            }}
          >
            保存
          </Button>
        </div>
      </div>
    )

  return (
    <div className='space-y-2'>
      <div className='flex min-w-0 items-center gap-2.5'>
        <ContactAvatar value={avatar} />
        <div className='min-w-0 flex-1 space-y-0.5 wrap-anywhere'>
          <p className='text-[15px] font-semibold'>
            {contact.name || '未填写姓名'}
          </p>
          {contact.role && (
            <p className='text-[13px] text-muted-foreground'>{contact.role}</p>
          )}
        </div>
        <Button
          ref={(button) => {
            if (!button || saving || !focusEditRef.current) return

            focusEditRef.current = false
            button.focus({ preventScroll: true })
          }}
          size='icon-sm'
          variant='ghost'
          aria-label={`编辑联系人${contact.name}`}
          className='text-muted-foreground'
          disabled={saving}
          onClick={() => setEditing(true)}
        >
          <Pencil aria-hidden className='size-3.5' />
        </Button>
      </div>
      {contact.channel && (
        <div className='flex items-center gap-2 text-muted-foreground'>
          <Mail aria-hidden className='size-4 shrink-0' />
          <span className='min-w-0 flex-1 wrap-anywhere'>
            {contact.channel}
          </span>
          <Button
            size='icon-sm'
            variant='ghost'
            aria-label='复制联系方式'
            onClick={copy}
          >
            <Copy aria-hidden className='size-3.5' />
          </Button>
        </div>
      )}
      {contact.note && (
        <p className='text-sm wrap-anywhere text-muted-foreground'>
          {contact.note}
        </p>
      )}
    </div>
  )
}
