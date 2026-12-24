'use client'

import * as React from 'react'
import { Dialog as DrawerPrimitive } from 'radix-ui'
import { useMergeRefs } from '@floating-ui/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { cn } from '@/lib/utils'
import { PortalContainerProvider } from '@/components/ui/portal-container'

type Direction = 'down' | 'up' | 'left' | 'right'

type ChangeReason =
  | 'outside-press'
  | 'escape-key'
  | 'close-press'
  | 'trigger-press'
  | 'swipe'

type DrawerProps = Omit<
  React.ComponentProps<typeof DrawerPrimitive.Root>,
  'onOpenChange'
> & {
  showSwipeHandle?: boolean
  swipeDirection?: Direction
  disablePointerDismissal?: boolean
  onOpenChange?: (
    open: boolean,
    details: { reason: ChangeReason; event: Event; cancel: () => void },
  ) => void
  onOpenChangeComplete?: (open: boolean) => void
}

type DrawerContextProps = DrawerProps & {
  swipeDirection: Direction
  change: (next: boolean, reason: ChangeReason, event: Event) => void
  current: React.RefObject<boolean>
  setNested: (open: boolean) => void
  nested: boolean
}

const DrawerContext = React.createContext<DrawerContextProps | null>(null)

function useDrawer() {
  const context = React.useContext(DrawerContext)

  if (!context) {
    throw new Error('useDrawer must be used within a Drawer.')
  }

  return context
}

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

function Drawer({
  modal = true,
  defaultOpen = false,
  open: controlled,
  onOpenChange,
  swipeDirection = 'down',
  children,
  ...props
}: DrawerProps) {
  const parent = React.useContext(DrawerContext)
  const [internal, setInternal] = React.useState(defaultOpen)
  const [nested, setNested] = React.useState(false)
  const open = controlled ?? internal
  const current = React.useRef(open)

  React.useLayoutEffect(() => {
    current.current = open

    return () => {
      current.current = false
    }
  }, [open])

  const setParentNested = parent?.setNested

  React.useLayoutEffect(() => {
    if (!open || !setParentNested) return

    setParentNested(true)

    return () => setParentNested(false)
  }, [open, setParentNested])

  function change(next: boolean, reason: ChangeReason, event: Event) {
    let cancelled = false

    onOpenChange?.(next, {
      reason,
      event,
      cancel: () => {
        cancelled = true
      },
    })

    if (!cancelled && controlled === undefined) setInternal(next)
  }

  return (
    <DrawerContext.Provider
      value={{
        ...props,
        current,
        open,
        change,
        modal,
        swipeDirection,
        nested,
        setNested,
      }}
    >
      <DrawerPrimitive.Root
        open={open}
        modal={modal}
        onOpenChange={(next) =>
          change(
            next,
            next ? 'trigger-press' : 'close-press',
            new Event('click'),
          )
        }
      >
        {children}
      </DrawerPrimitive.Root>
    </DrawerContext.Provider>
  )
}

type ButtonProps = React.ComponentProps<'button'> & {
  render?: React.ReactElement
}

function DrawerTrigger({ render, children, ...props }: ButtonProps) {
  return (
    <DrawerPrimitive.Trigger
      data-slot='drawer-trigger'
      asChild={!!render}
      {...props}
    >
      {render
        ? children === undefined
          ? render
          : React.cloneElement(render, {}, children)
        : children}
    </DrawerPrimitive.Trigger>
  )
}

const DrawerPortal = DrawerPrimitive.Portal

function DrawerClose({ render, children, ...props }: ButtonProps) {
  return (
    <DrawerPrimitive.Close
      data-slot='drawer-close'
      asChild={!!render}
      {...props}
    >
      {render
        ? children === undefined
          ? render
          : React.cloneElement(render, {}, children)
        : children}
    </DrawerPrimitive.Close>
  )
}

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
        ...(reduceMotion && { transitionDuration: '0s', animation: 'none' }),
      }}
      className={cn(
        'fixed inset-0 z-50 min-h-dvh bg-black/30 transition-opacity select-none supports-backdrop-filter:backdrop-blur-sm',
        className,
      )}
      {...props}
    />
  )
}

function DrawerSwipeHandle({
  className,
  ...props
}: React.ComponentProps<'div'>) {
  const { swipeDirection, change } = useDrawer()
  const vertical = swipeDirection === 'up' || swipeDirection === 'down'
  const sign = swipeDirection === 'up' || swipeDirection === 'left' ? -1 : 1
  const drag = React.useRef<{ start: number; id: number } | null>(null)

  const coordinate = (event: React.PointerEvent) =>
    vertical ? event.clientY : event.clientX

  function release(event: React.PointerEvent<HTMLDivElement>) {
    const panel = event.currentTarget.parentElement

    if (!panel || drag.current?.id !== event.pointerId) return

    const distance = (coordinate(event) - drag.current.start) * sign

    drag.current = null
    delete panel.dataset.swiping
    panel.style.removeProperty('transform')

    if (
      event.type === 'pointerup' &&
      distance > (vertical ? panel.offsetHeight : panel.offsetWidth) * 0.25
    )
      change(false, 'swipe', event.nativeEvent)
  }

  return (
    <div
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0) return

        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = { start: coordinate(event), id: event.pointerId }
      }}
      onPointerMove={(event) => {
        const panel = event.currentTarget.parentElement

        if (!panel || drag.current?.id !== event.pointerId) return

        const distance =
          Math.max(0, (coordinate(event) - drag.current.start) * sign) * sign

        panel.dataset.swiping = ''
        panel.style.transform =
          (vertical ? 'translateY(' : 'translateX(') + distance + 'px)'
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      data-slot='drawer-swipe-handle'
      aria-hidden='true'
      className={cn(
        'relative z-10 flex touch-none shrink-0 cursor-grab transition-opacity duration-(--ui-motion-base) group-data-nested-drawer-open/drawer-popup:opacity-0 group-data-nested-drawer-swiping/drawer-popup:opacity-100 group-data-[swipe-axis=x]/drawer-popup:h-full group-data-[swipe-axis=x]/drawer-popup:w-3 group-data-[swipe-axis=x]/drawer-popup:items-center group-data-[swipe-axis=y]/drawer-popup:h-3 group-data-[swipe-axis=y]/drawer-popup:w-full group-data-[swipe-axis=y]/drawer-popup:justify-center group-data-[swipe-direction=down]/drawer-popup:items-end group-data-[swipe-direction=left]/drawer-popup:order-last group-data-[swipe-direction=left]/drawer-popup:justify-start group-data-[swipe-direction=right]/drawer-popup:justify-end group-data-[swipe-direction=up]/drawer-popup:order-last group-data-[swipe-direction=up]/drawer-popup:items-start after:block after:shrink-0 after:rounded-full after:bg-muted group-data-[swipe-axis=x]/drawer-popup:after:h-[100px] group-data-[swipe-axis=x]/drawer-popup:after:w-1.5 group-data-[swipe-axis=y]/drawer-popup:after:h-1.5 group-data-[swipe-axis=y]/drawer-popup:after:w-[100px] active:cursor-grabbing',
        className,
      )}
      {...props}
    />
  )
}

type FocusTarget =
  | boolean
  | React.RefObject<HTMLElement | null>
  | (() => HTMLElement | null | boolean | undefined)

function focus(event: Event, target?: FocusTarget) {
  const element =
    typeof target === 'function'
      ? target()
      : typeof target === 'object'
        ? target.current
        : target

  if (element === false) event.preventDefault()
  if (element instanceof HTMLElement && element.isConnected) {
    event.preventDefault()
    element.focus({ preventScroll: true })
  }
}

const KeyboardContext = React.createContext(false)

function DrawerContent({
  className,
  children,
  overlayClassName,
  style,
  ref: forwardedRef,
  initialFocus,
  finalFocus,
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Content> & {
  overlayClassName?: string
  initialFocus?: FocusTarget
  finalFocus?: FocusTarget
}) {
  const {
    modal,
    swipeDirection,
    showSwipeHandle,
    disablePointerDismissal,
    change,
    open,
    current,
    nested,
    onOpenChangeComplete,
  } = useDrawer()

  const { reduceMotion, ref } = useDrawerMotion(forwardedRef)
  // 受控弹窗常在关闭时清空业务选择，此时仍需保留打开这一轮的焦点目标。
  const returnTarget = React.useRef<FocusTarget | undefined>(undefined)
  const keyboard = React.useContext(KeyboardContext)
  const [inset, setInset] = React.useState(0)
  const axis = swipeDirection === 'down' || swipeDirection === 'up' ? 'y' : 'x'

  React.useEffect(() => {
    const viewport = window.visualViewport

    if (!keyboard || !open || !viewport) return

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
  }, [keyboard, open])

  return (
    <DrawerPortal>
      {modal && <DrawerOverlay className={overlayClassName} />}
      <DrawerPrimitive.Content
        data-slot='drawer-popup'
        ref={ref}
        data-swipe-direction={swipeDirection}
        data-swipe-axis={axis}
        data-nested-drawer-open={nested ? '' : undefined}
        onEscapeKeyDown={(event) => {
          event.preventDefault()
          change(false, 'escape-key', event)
        }}
        onInteractOutside={(event) => {
          event.preventDefault()

          // 撤销等通知操作属于当前抽屉，不能同时触发点按遮罩关闭。
          if (
            event.target instanceof Element &&
            event.target.closest('[data-sonner-toast]')
          )
            return
          if (
            !disablePointerDismissal &&
            event.detail.originalEvent.type === 'pointerdown'
          )
            change(false, 'outside-press', event.detail.originalEvent)
        }}
        onOpenAutoFocus={(event) => {
          const active = document.activeElement

          returnTarget.current =
            finalFocus ??
            (active instanceof HTMLElement && active !== document.body
              ? () => active
              : undefined)

          focus(event, initialFocus)
          onOpenChangeComplete?.(true)
        }}
        onCloseAutoFocus={(event) => {
          if (current.current) {
            event.preventDefault()

            return
          }

          focus(event, finalFocus ?? returnTarget.current)
          onOpenChangeComplete?.(false)
        }}
        style={{
          ...style,
          ...(reduceMotion && { transitionDuration: '0s', animation: 'none' }),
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
          'data-[swipe-direction=up]:top-0 data-[swipe-direction=up]:origin-top data-[swipe-direction=up]:[--closed-transform:translateY(calc(-100%-var(--drawer-inset)-2px))]',
          'data-[swipe-direction=left]:left-0 data-[swipe-direction=left]:origin-left data-[swipe-direction=left]:[--closed-transform:translateX(calc(-100%-var(--drawer-inset)-2px))]',
          'data-[swipe-direction=right]:right-0 data-[swipe-direction=right]:origin-right data-[swipe-direction=right]:[--closed-transform:translateX(calc(100%+var(--drawer-inset)+2px))]',
          className,
        )}
        {...props}
      >
        {showSwipeHandle && <DrawerSwipeHandle />}
        <DrawerBody>{children}</DrawerBody>
      </DrawerPrimitive.Content>
    </DrawerPortal>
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
        'flex min-h-0 flex-1 touch-auto flex-col overflow-hidden overscroll-contain rounded-[inherit] transition-opacity duration-(--ui-motion-base) ease-(--ui-motion-enter-ease) select-text group-data-nested-drawer-open/drawer-popup:opacity-0 group-data-nested-drawer-swiping/drawer-popup:opacity-100 group-data-swiping/drawer-popup:select-none',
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

function DrawerVirtualKeyboardProvider({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <KeyboardContext.Provider value={true}>{children}</KeyboardContext.Provider>
  )
}

export {
  Drawer,
  DrawerPortal,
  DrawerOverlay,
  DrawerSwipeHandle,
  DrawerTrigger,
  DrawerClose,
  DrawerContent,
  DrawerHeader,
  DrawerFooter,
  DrawerTitle,
  DrawerDescription,
  DrawerVirtualKeyboardProvider,
}
