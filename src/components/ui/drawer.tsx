'use client'

import * as React from 'react'
import { Dialog as DrawerPrimitive } from 'radix-ui'
import { useMergeRefs } from '@floating-ui/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { restoreDialogFocus } from '@/lib/a11y/dialog-focus'
import { cn } from '@/lib/utils'
import { PortalContainerProvider } from '@/components/ui/portal-container'

type DrawerProps = Pick<
  React.ComponentProps<typeof DrawerPrimitive.Root>,
  'modal' | 'children' | 'onOpenChange'
> & { open: boolean }

const DrawerContext = React.createContext<{
  open: boolean
  current: React.RefObject<boolean>
  trigger: React.RefObject<HTMLButtonElement | null>
  modal: boolean
  nested: boolean
  setNested: (open: boolean) => void
  onOpenChange?: (open: boolean) => void
} | null>(null)

function useDrawerMotion(forwardedRef: React.Ref<HTMLDivElement> | undefined) {
  const reduceMotion = useReducedMotion()
  const motionRef = React.useRef<HTMLDivElement | null>(null)
  const ref = useMergeRefs([motionRef, forwardedRef])

  React.useLayoutEffect(() => {
    const element = motionRef.current

    if (!reduceMotion || !element) return

    const motionElements = [
      element,
      ...element.querySelectorAll<HTMLElement>(
        ':scope > [data-slot="drawer-content"], :scope > [data-slot="drawer-swipe-handle"]',
      ),
    ]

    // 退场中保留 drawer-presence 的动画名，让 Radix 收到结束事件。
    // 修改 transition-duration 不会终止浏览器已经启动的 CSS 过渡。
    for (const motionElement of motionElements) {
      motionElement
        .getAnimations()
        .filter((animation) => animation instanceof CSSTransition)
        .forEach((animation) => animation.finish())
    }
  }, [reduceMotion])

  return { reduceMotion, ref }
}

function Drawer({ open, modal = true, onOpenChange, children }: DrawerProps) {
  const setParentNested = React.useContext(DrawerContext)?.setNested
  const [nested, setNested] = React.useState(false)
  const current = React.useRef(open)
  const trigger = React.useRef<HTMLButtonElement>(null)

  React.useLayoutEffect(() => {
    current.current = open

    if (open) setParentNested?.(true)

    return () => {
      current.current = false

      if (open) setParentNested?.(false)
    }
  }, [open, setParentNested])

  return (
    <DrawerContext.Provider
      value={{ open, current, trigger, modal, nested, setNested, onOpenChange }}
    >
      <DrawerPrimitive.Root
        open={open}
        modal={modal}
        onOpenChange={onOpenChange}
      >
        {children}
      </DrawerPrimitive.Root>
    </DrawerContext.Provider>
  )
}

function DrawerTrigger({
  ref,
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Trigger>) {
  const context = React.use(DrawerContext)
  const merged = useMergeRefs([context?.trigger, ref])

  return <DrawerPrimitive.Trigger ref={merged} {...props} />
}

const DrawerClose = DrawerPrimitive.Close

function DrawerOverlay({
  className,
  style,
  ref: forwardedRef,
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Overlay>) {
  const { reduceMotion, ref } = useDrawerMotion(forwardedRef)

  return (
    <DrawerPrimitive.Overlay
      data-slot='drawer-overlay'
      ref={ref}
      style={{
        ...style,
        ...(reduceMotion && { transitionDuration: '0s' }),
      }}
      className={cn(
        'fixed inset-0 z-50 min-h-dvh bg-black/30 transition-opacity select-none supports-backdrop-filter:backdrop-blur-sm',
        className,
      )}
      {...props}
    />
  )
}

function DrawerSwipeHandle({ onDismiss }: { onDismiss: () => void }) {
  const drag = React.useRef<{ start: number; id: number } | null>(null)

  function release(event: React.PointerEvent<HTMLDivElement>) {
    const panel = event.currentTarget.parentElement

    if (!panel || drag.current?.id !== event.pointerId) return

    const distance = event.clientY - drag.current.start

    drag.current = null
    delete panel.dataset.swiping
    panel.style.removeProperty('transform')

    if (event.type === 'pointerup' && distance > panel.offsetHeight * 0.25)
      onDismiss()
  }

  return (
    <div
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0) return

        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = { start: event.clientY, id: event.pointerId }
      }}
      onPointerMove={(event) => {
        const panel = event.currentTarget.parentElement

        if (!panel || drag.current?.id !== event.pointerId) return

        const distance = Math.max(0, event.clientY - drag.current.start)

        panel.dataset.swiping = ''
        panel.style.transform = 'translateY(' + distance + 'px)'
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      data-slot='drawer-swipe-handle'
      aria-hidden='true'
      className='relative z-10 flex h-3 w-full shrink-0 cursor-grab touch-none items-end justify-center transition-opacity duration-(--ui-motion-base) group-data-nested-drawer-open/drawer-popup:opacity-0 after:block after:h-1.5 after:w-[100px] after:rounded-full after:bg-muted active:cursor-grabbing'
    />
  )
}

function DrawerContent({
  className,
  children,
  overlayClassName,
  style,
  ref: forwardedRef,
  direction = 'down',
  showSwipeHandle = false,
  keyboardAware = false,
  onOpenAutoFocus,
  onCloseAutoFocus,
  onEscapeKeyDown,
  onInteractOutside,
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Content> & {
  overlayClassName?: string
  direction?: 'down' | 'left' | 'right'
  showSwipeHandle?: boolean
  keyboardAware?: boolean
}) {
  const context = React.use(DrawerContext)

  if (!context) throw new Error('DrawerContent 缺少 Drawer')

  const { modal, open, current, nested, onOpenChange } = context
  const { reduceMotion, ref } = useDrawerMotion(forwardedRef)
  const returnTarget = React.useRef<HTMLElement | null>(null)
  const [inset, setInset] = React.useState(0)
  const axis = direction === 'down' ? 'y' : 'x'

  React.useEffect(() => {
    const viewport = window.visualViewport

    if (!keyboardAware || !open || !viewport) return

    const update = () =>
      setInset(
        Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop),
      )

    update()
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)

    return () => {
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
    }
  }, [keyboardAware, open])

  return (
    <DrawerPrimitive.Portal>
      {modal && <DrawerOverlay className={overlayClassName} />}
      <DrawerPrimitive.Content
        data-slot='drawer-popup'
        ref={ref}
        data-swipe-direction={direction}
        data-swipe-axis={axis}
        data-nested-drawer-open={nested ? '' : undefined}
        onEscapeKeyDown={(event) => {
          onEscapeKeyDown?.(event)

          // 浮层可能先于抽屉响应 Esc 并卸载，仍需按原始事件路径判断层级。
          if (
            event
              .composedPath()
              .some(
                (node) =>
                  node instanceof Element &&
                  node.matches(
                    '[data-slot="dialog-content"], [role="alertdialog"], [role="listbox"], [role="menu"], [data-slot="popover-content"], [role="combobox"][aria-expanded="true"]:not([data-slot="command-input"])',
                  ),
              )
          )
            event.preventDefault()
        }}
        onInteractOutside={(event) => {
          onInteractOutside?.(event)

          if (
            event.target instanceof Element &&
            event.target.closest('[data-sonner-toast]')
          )
            event.preventDefault()
        }}
        onOpenAutoFocus={(event) => {
          const active = document.activeElement

          returnTarget.current =
            active instanceof HTMLElement && active !== document.body
              ? active
              : null

          onOpenAutoFocus?.(event)
        }}
        onCloseAutoFocus={(event) => {
          // Radix 延迟回焦，退出期间重新打开时不能再执行上一轮的清理。
          if (current.current) {
            event.preventDefault()

            return
          }

          onCloseAutoFocus?.(event)

          // 有入口时让 Radix 回到它。只有通过状态打开的无入口抽屉才恢复旧焦点。
          if (!event.defaultPrevented && !context.trigger.current?.isConnected)
            restoreDialogFocus(event, returnTarget.current)
        }}
        style={{
          ...style,
          ...(reduceMotion && { transitionDuration: '0s' }),
          ...(inset && {
            bottom: inset,
            maxHeight: 'calc(100% - ' + inset + 'px - 2 * var(--drawer-inset))',
          }),
        }}
        className={cn(
          'group/drawer-popup pointer-events-auto fixed z-50 m-(--drawer-inset,0px) flex h-(--drawer-content-height) max-h-[min(var(--drawer-content-max-height,100%),calc(100%-var(--drawer-inset,0px)*2))] min-h-0 w-(--drawer-content-width,auto) flex-col rounded-[min(var(--radius-4xl),24px)] border border-popover bg-popover text-sm text-popover-foreground shadow-xl transition-[transform,opacity,filter] will-change-transform outline-none select-none [--drawer-inset:--spacing(2)] dark:border-border',
          'data-nested-drawer-open:overflow-hidden data-nested-drawer-open:brightness-95',
          '[--drawer-content-height:auto] data-[swipe-axis=x]:[--drawer-content-width:75%] data-[swipe-axis=y]:[--drawer-content-height:70dvh] data-[swipe-axis=y]:[--drawer-content-max-height:70dvh] data-[swipe-axis=x]:sm:[--drawer-content-width:24rem]',
          'data-[swipe-axis=y]:inset-x-0 data-[swipe-axis=x]:inset-y-0 data-[swipe-axis=x]:flex-row',
          'data-[swipe-direction=down]:bottom-0 data-[swipe-direction=down]:origin-bottom data-[swipe-direction=down]:[--closed-transform:translateY(calc(100%+var(--drawer-inset)+2px))]',
          'data-[swipe-direction=left]:left-0 data-[swipe-direction=left]:origin-left data-[swipe-direction=left]:[--closed-transform:translateX(calc(-100%-var(--drawer-inset)-2px))]',
          'data-[swipe-direction=right]:right-0 data-[swipe-direction=right]:origin-right data-[swipe-direction=right]:[--closed-transform:translateX(calc(100%+var(--drawer-inset)+2px))]',
          className,
        )}
        {...props}
      >
        {showSwipeHandle && direction === 'down' && onOpenChange && (
          <DrawerSwipeHandle onDismiss={() => onOpenChange(false)} />
        )}
        <DrawerBody>{children}</DrawerBody>
      </DrawerPrimitive.Content>
    </DrawerPrimitive.Portal>
  )
}

// Portal 容器挂载后只更新正文，避免重新计算遮罩与滑动面板。
function DrawerBody({ children }: { children: React.ReactNode }) {
  const [contentElement, setContentElement] =
    React.useState<HTMLDivElement | null>(null)

  return (
    <div
      data-slot='drawer-content'
      className={cn(
        'flex min-h-0 flex-1 touch-auto flex-col overflow-hidden overscroll-contain rounded-[inherit] transition-opacity duration-(--ui-motion-base) ease-(--ui-motion-enter-ease) select-text group-data-nested-drawer-open/drawer-popup:opacity-0 group-data-swiping/drawer-popup:select-none',
      )}
      ref={setContentElement}
    >
      <PortalContainerProvider container={contentElement}>
        {children}
      </PortalContainerProvider>
    </div>
  )
}

function DrawerHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot='drawer-header'
      className={cn(
        'flex shrink-0 flex-col gap-0.5 p-4 pb-0 group-data-[swipe-axis=y]/drawer-popup:text-center md:gap-1.5 md:text-left',
        className,
      )}
      {...props}
    />
  )
}

function DrawerFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot='drawer-footer'
      className={cn('mt-auto flex shrink-0 flex-col gap-2 p-4 pt-0', className)}
      {...props}
    />
  )
}

function DrawerTitle({
  className,
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Title>) {
  return (
    <DrawerPrimitive.Title
      data-slot='drawer-title'
      className={cn(
        'cn-font-heading text-base font-medium text-foreground',
        className,
      )}
      {...props}
    />
  )
}

function DrawerDescription({
  className,
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Description>) {
  return (
    <DrawerPrimitive.Description
      data-slot='drawer-description'
      className={cn('text-sm text-balance text-muted-foreground', className)}
      {...props}
    />
  )
}

export {
  Drawer,
  DrawerTrigger,
  DrawerClose,
  DrawerContent,
  DrawerHeader,
  DrawerFooter,
  DrawerTitle,
  DrawerDescription,
}
