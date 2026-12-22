import type { ReactNode } from 'react'
import { Check, Pencil, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { cn } from '@/lib/utils'
import { useProfileField } from '../../hooks/use-profile-field'
import type { ProfileField } from '../../types'

interface EditableFieldProps {
  field: ProfileField
  value: string
  children: (trigger: ReactNode) => ReactNode
}

export function EditableField({ field, value, children }: EditableFieldProps) {
  const {
    editing,
    saving,
    draft,
    error,
    label,
    changeDraft,
    changeOpen,
    save,
    inputRef,
    triggerRef,
  } = useProfileField(field, value)

  const reduced = useReducedMotion()
  const name = field === 'name'
  const id = 'profile-' + field

  const trigger = (
    <CollapsibleTrigger asChild disabled={saving}>
      <Button
        ref={triggerRef}
        type='button'
        disabled={saving}
        aria-label={name ? '编辑用户名' : '更换邮箱'}
        variant={name ? 'ghost' : 'outline'}
        size={name ? 'icon-sm' : 'sm'}
        className={
          name ? 'text-muted-foreground aria-expanded:bg-muted' : 'text-[13px]'
        }
      >
        {name ? <Pencil className='size-[15px]' /> : '更换邮箱'}
      </Button>
    </CollapsibleTrigger>
  )

  return (
    <Collapsible open={editing} onOpenChange={changeOpen} disabled={saving}>
      {children(trigger)}
      <CollapsibleContent
        inert={!editing}
        className={reduced ? 'animate-none!' : undefined}
      >
        <form
          noValidate
          aria-busy={saving}
          className={cn(
            'px-1 py-2',
            name
              ? 'pt-4'
              : 'pb-4 @min-[510px]/profile:pl-[5.5rem] @min-[910px]/profile:pl-[7.25rem]',
          )}
          onSubmit={(event) => {
            event.preventDefault()
            save()
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.keyCode === 229) return
            if (event.key === 'Escape') {
              event.preventDefault()
              changeOpen(false)
            }
          }}
        >
          <div className='flex items-center gap-1'>
            <Input
              ref={inputRef}
              id={id}
              aria-label={name ? label : '新邮箱地址'}
              value={draft}
              type={name ? 'text' : 'email'}
              readOnly={saving}
              aria-invalid={!!error}
              aria-describedby={error ? id + '-error' : undefined}
              onChange={(event) => changeDraft(event.target.value)}
            />
            <Button
              type='submit'
              size='icon-sm'
              disabled={saving}
              aria-label={'保存' + label}
            >
              {saving ? <Spinner /> : <Check />}
            </Button>
            <Button
              type='button'
              variant='ghost'
              size='icon-sm'
              disabled={saving}
              aria-label={'取消编辑' + label}
              onClick={() => changeOpen(false)}
            >
              <X />
            </Button>
          </div>
          {error && (
            <p
              id={id + '-error'}
              className='mt-2 text-xs text-destructive'
              role='alert'
            >
              {error}
            </p>
          )}
        </form>
      </CollapsibleContent>
    </Collapsible>
  )
}
