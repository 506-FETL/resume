'use client'

import * as React from 'react'
import { Command } from 'cmdk'
import { ChevronDownIcon, XIcon, CheckIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { usePortalContainer } from './portal-container'
import { Popover, PopoverAnchor, PopoverContent } from './popover'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from './input-group'

interface ComboboxProps {
  input: React.ComponentProps<'input'> & { value: string }
  className?: string
  children?: React.ReactNode
  footer?: React.ReactNode
  items: {
    value: string
    label: React.ReactNode
    selected: boolean
    onSelect: () => void
  }[]
  empty: React.ReactNode
  onClear?: () => void
  onOpenChange?: (open: boolean) => void
  onHighlight?: (value: string) => void
  onScroll?: React.UIEventHandler<HTMLDivElement>
  contentStyle?: React.CSSProperties
}

export function Combobox({
  input,
  className,
  children,
  footer,
  items,
  empty,
  onClear,
  onOpenChange,
  onHighlight,
  onScroll,
  contentStyle,
}: ComboboxProps) {
  const container = usePortalContainer()
  const field = React.useRef<HTMLInputElement>(null)
  const [list, setList] = React.useState<HTMLDivElement | null>(null)
  const [requestedOpen, setOpen] = React.useState(false)
  const open = requestedOpen && (empty !== null || items.length > 0)
  // 公司须明确选中，不能由 cmdk 自动选中首个同名结果。
  const [highlight, setHighlight] = React.useState('none')
  const clear = !!onClear && !!input.value

  function toggle(next: boolean) {
    if (next === requestedOpen) return

    setOpen(next)
    setHighlight('none')
    onOpenChange?.(next)
  }

  function highlightItem(key: string) {
    setHighlight(key)

    if (key.startsWith('item:')) onHighlight?.(key.slice(5))
  }

  // cmdk 的 Input 会覆盖表单 id 和展开状态，保留原字段与标签关联。
  React.useLayoutEffect(() => {
    const active = list?.querySelector('[role="option"][aria-selected="true"]')

    if (open && highlight !== 'none' && active?.id)
      field.current?.setAttribute('aria-activedescendant', active.id)
    else field.current?.removeAttribute('aria-activedescendant')
  }, [list, open, highlight])

  return (
    <Popover open={open} onOpenChange={toggle}>
      <Command
        className='min-w-0'
        shouldFilter={false}
        vimBindings={false}
        loop
        value={highlight}
        onValueChange={highlightItem}
      >
        <PopoverAnchor asChild>
          <InputGroup className={cn('w-auto', className)}>
            <InputGroupInput
              {...input}
              ref={field}
              role='combobox'
              autoComplete='off'
              aria-autocomplete='list'
              aria-expanded={open}
              aria-controls={open ? list?.id : undefined}
              onKeyDown={(event) => {
                if (event.key === 'Tab' && !event.defaultPrevented)
                  toggle(false)
                if (open) return
                if (
                  ['Home', 'End', 'Enter', 'ArrowDown', 'ArrowUp'].includes(
                    event.key,
                  )
                )
                  event.stopPropagation()
                if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return

                event.preventDefault()
                toggle(true)

                const option = items.at(event.key === 'ArrowDown' ? 0 : -1)

                if (option) highlightItem('item:' + option.value)
              }}
              onChange={(event) => {
                setHighlight('none')
                input.onChange?.(event)
                toggle(true)
              }}
              onBlur={(event) => {
                if (!open) toggle(false)

                input.onBlur?.(event)
              }}
              onClick={() => toggle(true)}
            />
            <InputGroupAddon align='inline-end'>
              <InputGroupButton
                type='button'
                size='icon-xs'
                variant='ghost'
                tabIndex={-1}
                disabled={input.disabled}
                aria-label={clear ? '清除选择' : '切换选项'}
                onMouseDown={(e) => {
                  e.preventDefault()
                  field.current?.focus({ preventScroll: true })
                }}
                onClick={() => {
                  field.current?.focus({ preventScroll: true })

                  if (clear) {
                    setHighlight('none')
                    onClear()
                  } else toggle(!open)
                }}
              >
                {clear ? (
                  <XIcon />
                ) : (
                  <ChevronDownIcon
                    className={cn(
                      'motion-safe:transition-transform',
                      open && 'rotate-180',
                    )}
                  />
                )}
              </InputGroupButton>
            </InputGroupAddon>
            {children}
          </InputGroup>
        </PopoverAnchor>
        <PopoverContent
          data-slot='combobox-content'
          portalContainer={container}
          align='start'
          className='pointer-events-auto w-(--radix-popover-trigger-width) max-w-(--radix-popover-content-available-width) gap-0 overflow-hidden p-0'
          style={contentStyle}
          onOpenAutoFocus={(e) => e.preventDefault()}
          onEscapeKeyDown={(event) => {
            if (open && event.target === field.current) event.stopPropagation()
          }}
          onCloseAutoFocus={(e) => e.preventDefault()}
          onInteractOutside={(e) => {
            if (
              e.target instanceof Node &&
              field.current?.parentElement?.contains(e.target)
            )
              e.preventDefault()
          }}
        >
          {!items.length && (
            <div className='py-2 text-center text-sm text-muted-foreground'>
              {empty}
            </div>
          )}
          <Command.List
            ref={setList}
            data-slot='combobox-list'
            onScroll={onScroll}
            className='no-scrollbar max-h-[min(15rem,var(--radix-popover-content-available-height))] scroll-py-1 overflow-y-auto overscroll-contain p-1'
          >
            {items.map((item) => (
              <Command.Item
                key={item.value}
                value={'item:' + item.value}
                onMouseDown={(e) => e.preventDefault()}
                onSelect={() => {
                  item.onSelect()
                  toggle(false)
                  field.current?.focus({ preventScroll: true })
                }}
                className='relative flex w-full cursor-default items-center gap-2 rounded-sm py-1.5 pr-8 pl-2 text-sm outline-hidden select-none data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground [&_svg]:size-4'
              >
                {item.label}
                {item.selected && (
                  <CheckIcon className='pointer-events-none absolute right-2' />
                )}
              </Command.Item>
            ))}
          </Command.List>
          {footer}
        </PopoverContent>
      </Command>
    </Popover>
  )
}
