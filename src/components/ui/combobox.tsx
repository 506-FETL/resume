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

type InputReason = 'input-change' | 'clear-press'

type Props<T> = {
  children: React.ReactNode
  items?: readonly T[]
  filteredItems?: readonly T[]
  disabled?: boolean
  inputValue?: string
  onInputValueChange?: (value: string, details: { reason: InputReason }) => void
  onOpenChange?: (open: boolean) => void
  onItemHighlighted?: (item: T, details: { index: number }) => void
  itemToStringLabel?: (item: T) => string
  itemToStringValue?: (item: T) => string
  isItemEqualToValue?: (item: T, value: T) => boolean
} & (
  | {
      multiple: true
      value?: T[]
      defaultValue?: T[]
      onValueChange?: (items: T[]) => void
    }
  | {
      multiple?: false
      value?: T | null
      defaultValue?: T | null
      onValueChange?: (item: T | null) => void
    }
)

function useComboboxAnchor() {
  return React.useRef<HTMLDivElement>(null)
}

type Context = {
  open: boolean
  disabled: boolean
  toggle: (open: boolean) => void
  text: string
  input: React.RefObject<HTMLInputElement | null>
  list: HTMLDivElement | null
  setList: (list: HTMLDivElement | null) => void
  highlight: string
  edit: (value: string, reason: InputReason) => void
  items: readonly unknown[]
  selected: unknown[]
  choose: (item: unknown) => void
  keyOf: (item: unknown) => string
  isSelected: (item: unknown) => boolean
}

const Combo = React.createContext<Context | null>(null)

function useCombo() {
  const context = React.use(Combo)

  if (!context) throw new Error('组合框缺少根组件')

  return context
}

function Combobox<T = string>(props: Props<T>) {
  const {
    items = [],
    filteredItems,
    inputValue,
    disabled = false,
    itemToStringLabel = String,
    itemToStringValue = String,
    isItemEqualToValue = Object.is,
  } = props

  const [local, setLocal] = React.useState<T | T[] | null>(
    props.defaultValue ?? null,
  )

  const [query, setQuery] = React.useState<string | null>(null)
  const [open, setOpen] = React.useState(false)
  // cmdk 默认高亮第一项。新建和同名公司都必须由用户主动选择。
  const [highlight, setHighlight] = React.useState('none')
  const input = React.useRef<HTMLInputElement>(null)
  const [list, setList] = React.useState<HTMLDivElement | null>(null)
  const value = props.value === undefined ? local : props.value
  const selected = value === null ? [] : Array.isArray(value) ? value : [value]

  const text =
    inputValue ??
    query ??
    (props.multiple || !selected.length ? '' : itemToStringLabel(selected[0]))

  const keyOf = (item: unknown) => 'item:' + itemToStringValue(item as T)

  const isSelected = (item: unknown) =>
    selected.some((v) => isItemEqualToValue(item as T, v))

  const filter = (query ?? inputValue ?? '').trim().toLocaleLowerCase()

  const shown =
    filteredItems ??
    items.filter((item) =>
      itemToStringLabel(item).toLocaleLowerCase().includes(filter),
    )

  function toggle(next: boolean) {
    if (disabled || next === open) return

    setOpen(next)
    setHighlight('none')

    if (!next) setQuery(null)

    props.onOpenChange?.(next)
  }

  function edit(next: string, reason: InputReason) {
    setQuery(next)
    setHighlight('none')
    props.onInputValueChange?.(next, { reason })

    if (reason === 'clear-press') {
      if (props.multiple) {
        setLocal([])
        props.onValueChange?.([])
      } else {
        setLocal(null)
        props.onValueChange?.(null)
      }
    } else toggle(true)
  }

  function choose(value: unknown) {
    const item = value as T

    if (props.multiple) {
      const next = isSelected(item)
        ? selected.filter((v) => !isItemEqualToValue(item, v))
        : [...selected, item]

      setLocal(next)
      props.onValueChange?.(next)
      setQuery(null)
    } else {
      setLocal(item)
      props.onValueChange?.(item)
      toggle(false)
    }

    input.current?.focus({ preventScroll: true })
  }

  return (
    <Combo.Provider
      value={{
        open,
        disabled,
        toggle,
        text,
        input,
        list,
        setList,
        highlight,
        edit,
        items: shown,
        selected,
        choose,
        keyOf,
        isSelected,
      }}
    >
      <Popover open={open} onOpenChange={toggle}>
        <Command
          className='min-w-0'
          shouldFilter={false}
          vimBindings={false}
          loop
          value={highlight}
          onValueChange={(key) => {
            setHighlight(key)

            const index = shown.findIndex((item) => keyOf(item) === key)

            if (index >= 0) props.onItemHighlighted?.(shown[index], { index })
          }}
          onKeyDown={(event) => {
            if (
              !open &&
              (event.key === 'ArrowDown' || event.key === 'ArrowUp')
            ) {
              event.preventDefault()
              toggle(true)

              const index = event.key === 'ArrowDown' ? 0 : shown.length - 1

              if (shown.length) {
                setHighlight(keyOf(shown[index]))
                props.onItemHighlighted?.(shown[index], { index })
              }
            }
          }}
        >
          {props.children}
        </Command>
      </Popover>
    </Combo.Provider>
  )
}

function ComboInput({
  chips,
  ...props
}: React.ComponentProps<'input'> & { chips?: boolean }) {
  const { input, list, highlight, open, toggle, text, edit, disabled } =
    useCombo()

  // cmdk 在列表装载时生成选项 ID，保留业务输入框自身的 id 和关联标签。
  React.useLayoutEffect(() => {
    const field = input.current

    if (!field) return

    const active = list?.querySelector('[role="option"][aria-selected="true"]')

    if (open && highlight !== 'none' && active?.id)
      field.setAttribute('aria-activedescendant', active.id)
    else field.removeAttribute('aria-activedescendant')
  }, [input, list, open, highlight])

  const Input = chips ? 'input' : InputGroupInput

  return (
    <Input
      {...props}
      ref={input}
      role='combobox'
      autoComplete='off'
      aria-autocomplete='list'
      disabled={disabled || props.disabled}
      aria-expanded={open}
      aria-controls={open ? list?.id : undefined}
      onKeyDown={(event) => {
        if (!open && ['Home', 'End', 'Enter'].includes(event.key))
          event.stopPropagation()

        props.onKeyDown?.(event)
      }}
      value={text}
      onChange={(event) => edit(event.target.value, 'input-change')}
      onClick={() => toggle(true)}
    />
  )
}

function ComboboxInput({
  className,
  children,
  showClear = false,
  showTrigger = true,
  ...props
}: React.ComponentProps<'input'> & {
  showClear?: boolean
  showTrigger?: boolean
}) {
  const { input, disabled, open, text, edit, toggle } = useCombo()
  const clear = showClear && !!text

  return (
    <PopoverAnchor asChild>
      <InputGroup className={cn('w-auto', className)}>
        <ComboInput {...props} />
        <InputGroupAddon align='inline-end'>
          {(clear || showTrigger) && (
            <InputGroupButton
              type='button'
              size='icon-xs'
              variant='ghost'
              tabIndex={-1}
              disabled={disabled || props.disabled}
              aria-label={clear ? '清除选择' : '切换选项'}
              data-slot={clear ? 'combobox-clear' : 'combobox-trigger'}
              onMouseDown={(e) => {
                e.preventDefault()
                input.current?.focus({ preventScroll: true })
              }}
              onClick={() => {
                input.current?.focus({ preventScroll: true })

                if (clear) edit('', 'clear-press')
                else toggle(!open)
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
          )}
        </InputGroupAddon>
        {children}
      </InputGroup>
    </PopoverAnchor>
  )
}

function ComboboxContent({
  anchor,
  className,
  ...props
}: React.ComponentProps<typeof PopoverContent> & {
  anchor?: ReturnType<typeof useComboboxAnchor>
}) {
  const { input } = useCombo()
  const container = usePortalContainer()

  return (
    <PopoverContent
      data-slot='combobox-content'
      portalContainer={container}
      align='start'
      className={cn(
        'pointer-events-auto w-(--radix-popover-trigger-width) max-w-(--radix-popover-content-available-width) gap-0 overflow-hidden p-0 [--anchor-width:var(--radix-popover-trigger-width)]',
        className,
      )}
      onOpenAutoFocus={(e) => e.preventDefault()}
      onCloseAutoFocus={(e) => e.preventDefault()}
      onInteractOutside={(e) => {
        const group = anchor?.current ?? input.current?.parentElement

        if (e.target instanceof Node && group?.contains(e.target))
          e.preventDefault()
      }}
      {...props}
    />
  )
}

function ComboboxCollection<T>({
  children,
}: {
  children: (item: T) => React.ReactNode
}) {
  return useCombo().items.map((item) => children(item as T))
}

function ComboboxList<T>({
  children,
  className,
  ...props
}: Omit<React.ComponentProps<'div'>, 'children'> & {
  children: React.ReactNode | ((item: T) => React.ReactNode)
}) {
  const { setList } = useCombo()

  return (
    <Command.List
      data-slot='combobox-list'
      ref={setList}
      className={cn(
        'no-scrollbar max-h-[min(15rem,var(--radix-popover-content-available-height))] scroll-py-1 overflow-y-auto overscroll-contain p-1',
        className,
      )}
      {...props}
    >
      {typeof children === 'function' ? (
        <ComboboxCollection>{children}</ComboboxCollection>
      ) : (
        children
      )}
    </Command.List>
  )
}

function ComboboxItem<T>({
  value,
  children,
}: {
  value: T
  children: React.ReactNode
}) {
  const { choose, keyOf, isSelected } = useCombo()

  return (
    <Command.Item
      data-slot='combobox-item'
      value={keyOf(value)}
      onMouseDown={(e) => e.preventDefault()}
      onSelect={() => choose(value)}
      className='relative flex w-full cursor-default items-center gap-2 rounded-sm py-1.5 pr-8 pl-2 text-sm outline-hidden select-none data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground [&_svg]:size-4'
    >
      {children}
      {isSelected(value) && (
        <CheckIcon className='pointer-events-none absolute right-2' />
      )}
    </Command.Item>
  )
}

function ComboboxEmpty({ children }: React.PropsWithChildren) {
  return useCombo().items.length ? null : (
    <div className='py-2 text-center text-sm text-muted-foreground'>
      {children}
    </div>
  )
}

function ComboboxChips(props: React.ComponentProps<'div'>) {
  return (
    <PopoverAnchor asChild>
      <div
        className='flex min-h-9 flex-wrap items-center gap-1 rounded-md border p-1'
        {...props}
      />
    </PopoverAnchor>
  )
}

function ComboboxChipsInput(props: React.ComponentProps<'input'>) {
  return (
    <ComboInput chips className='min-w-16 flex-1 outline-none' {...props} />
  )
}

function ComboboxValue<T>({
  children,
}: {
  children: (items: T[]) => React.ReactNode
}) {
  return children(useCombo().selected as T[])
}

function ComboboxChip({ children }: { children: string }) {
  const { choose } = useCombo()

  return (
    <span className='inline-flex items-center gap-1 rounded bg-muted px-1.5 text-sm'>
      {children}
      <button
        type='button'
        aria-label={'移除' + children}
        data-slot='combobox-chip-remove'
        onClick={() => choose(children)}
      >
        <XIcon className='size-3' />
      </button>
    </span>
  )
}

const ComboboxGroup = Command.Group
const ComboboxSeparator = Command.Separator

function ComboboxLabel(props: React.ComponentProps<'div'>) {
  return (
    <div className='px-2 py-1.5 text-xs text-muted-foreground' {...props} />
  )
}

export {
  Combobox,
  ComboboxInput,
  ComboboxContent,
  ComboboxList,
  ComboboxItem,
  ComboboxGroup,
  ComboboxLabel,
  ComboboxCollection,
  ComboboxEmpty,
  ComboboxSeparator,
  ComboboxChips,
  ComboboxChip,
  ComboboxChipsInput,
  ComboboxValue,
  useComboboxAnchor,
}
