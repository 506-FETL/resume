import { restoreDialogFocus } from '@/lib/a11y/dialog-focus'
import type { CSSProperties, ReactNode } from 'react'
import { useRef } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/drawer'

interface ShareDrawerProps {
  returnFocusTo?: HTMLElement | null
  open: boolean
  busy?: boolean
  title: ReactNode
  description?: string
  children: ReactNode
  footer: ReactNode
  onOpenChange: (open: boolean) => void
  onClosed?: () => void
}

export default function ShareDrawer({
  open,
  busy = false,
  returnFocusTo,
  title,
  description,
  children,
  footer,
  onOpenChange,
  onClosed,
}: ShareDrawerProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null)

  return (
    <Drawer
      open={open}
      onOpenChange={(next) => {
        if (next || !busy) onOpenChange(next)
      }}
    >
      <DrawerContent
        direction='right'
        keyboardAware
        onOpenAutoFocus={(event) =>
          restoreDialogFocus(event, closeButtonRef.current)
        }
        onCloseAutoFocus={(event) => {
          restoreDialogFocus(event, returnFocusTo)
          onClosed?.()
        }}
        className='min-w-0 overflow-clip p-0'
        style={
          {
            '--drawer-content-height': '100%',
            '--drawer-content-width': 'min(36rem, calc(100vw - 1rem))',
          } as CSSProperties
        }
      >
        <DrawerHeader className='gap-1 border-b px-4 py-4 text-left sm:px-6'>
          <div className='flex min-w-0 items-start justify-between gap-3'>
            <DrawerTitle className='line-clamp-2 min-w-0 pt-1 text-lg leading-6 font-semibold break-words'>
              {title}
            </DrawerTitle>
            <Button
              ref={closeButtonRef}
              type='button'
              variant='ghost'
              size='icon-sm'
              className='shrink-0'
              aria-label='关闭分享面板'
              data-share-dialog-fallback=''
              disabled={busy}
              onClick={() => onOpenChange(false)}
            >
              <X />
            </Button>
          </div>
          <DrawerDescription className='sr-only'>
            {description ?? '选择简历、版本和访问权限。'}
          </DrawerDescription>
        </DrawerHeader>
        <div className='scrollbar-thin-subtle min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6'>
          {children}
        </div>
        <DrawerFooter className='flex-row items-center justify-end border-t px-4 pt-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] sm:px-6'>
          {footer}
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  )
}
