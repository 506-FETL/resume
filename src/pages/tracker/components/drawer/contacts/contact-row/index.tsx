import { Copy, Mail, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION } from '@/lib/motion'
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
  const reduce = useReducedMotion()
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
      <div className='flex min-w-0 items-center gap-1'>
        <Button
          ref={(button) => {
            if (!button || saving || !focusEditRef.current) return

            focusEditRef.current = false
            button.focus({ preventScroll: true })
          }}
          variant='ghost'
          aria-label={`编辑联系人${contact.name}`}
          className='h-auto min-h-10 min-w-0 flex-1 justify-start gap-2.5 border-0 p-0 text-left whitespace-normal'
          disabled={saving}
          onClick={() => setEditing(true)}
        >
          <ContactAvatar value={avatar} />
          <span className='min-w-0 space-y-[3px] wrap-anywhere'>
            <span className='block text-sm'>
              {contact.name || '未填写姓名'}
            </span>
            {contact.role && (
              <span className='block text-xs leading-[17px] font-normal text-muted-foreground'>
                {contact.role}
              </span>
            )}
          </span>
        </Button>
        {contact.channel && (
          <Popover>
            <PopoverTrigger asChild>
              <Button
                size='icon-sm'
                variant='ghost'
                className='justify-end border-0 text-muted-foreground [@media(pointer:coarse)]:size-11'
                aria-label={`查看${contact.name}的联系方式`}
              >
                <Mail aria-hidden className='size-4' />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              align='end'
              aria-label='联系方式'
              className='w-fit max-w-[min(18rem,calc(100vw-2rem))] flex-row items-center gap-2 py-2 pr-2 pl-3'
              style={{ animationDuration: `${reduce ? 0 : DURATION.fast}s` }}
            >
              <span className='min-w-0 flex-1 select-text wrap-anywhere'>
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
            </PopoverContent>
          </Popover>
        )}
      </div>
      {contact.note && (
        <p className='text-[13px] wrap-anywhere text-muted-foreground'>
          {contact.note}
        </p>
      )}
    </div>
  )
}
