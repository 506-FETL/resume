import type { ComponentProps } from 'react'
import { useCallback, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Maximize2 } from 'lucide-react'
import { SimpleEditor } from '@/flows/editor/rich-text/simple/simple-editor'
import {
  ToolbarGroup,
  ToolbarSeparator,
} from '@/components/rich-text/ui-primitive/toolbar'
import { ImageUploadButton } from '@/components/rich-text/ui/image-upload-button'
import { LinkPopover } from '@/components/rich-text/ui/link-popover'
import { ListButton } from '@/components/rich-text/ui/list-button'
import { MarkButton } from '@/components/rich-text/ui/mark-button'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION } from '@/lib/motion'

export function NotesEditor({
  content,
  onChange,
  label,
}: Pick<ComponentProps<typeof SimpleEditor>, 'content' | 'onChange'> & {
  label: string
}) {
  const reduce = useReducedMotion()
  const [expanded, setExpanded] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  // 移动同一编辑器容器，放大和收起时保留正文、选区与撤销历史。
  const [host] = useState(() => document.createElement('div'))

  const mount = useCallback(
    (target: HTMLDivElement | null) => {
      if (target) target.appendChild(host)
    },
    [host],
  )

  const toolbar = (
    <>
      <ToolbarGroup>
        <MarkButton type='bold' tabIndex={0} />
        <MarkButton type='italic' />
        <MarkButton type='underline' />
      </ToolbarGroup>
      <ToolbarSeparator />
      <ToolbarGroup>
        <ListButton type='bulletList' />
        <ListButton type='orderedList' />
        <ListButton type='taskList' />
      </ToolbarGroup>
      <ToolbarSeparator />
      <ToolbarGroup>
        <LinkPopover />
        <ImageUploadButton aria-label='插入图片' />
      </ToolbarGroup>
      <Button
        ref={triggerRef}
        variant='ghost'
        size='icon-sm'
        className='sticky right-0 ml-auto shrink-0 bg-background text-muted-foreground'
        aria-label='放大编辑'
        onClick={() => setExpanded(true)}
      >
        <Maximize2 className='size-4' />
      </Button>
    </>
  )

  return (
    <>
      <div
        ref={!expanded ? mount : undefined}
        className='h-[255px] min-w-0 [&_.simple-editor-wrapper]:h-[255px]! [&_.simple-editor-wrapper]:shadow-none! [&_.simple-editor]:p-5! [&_.tiptap-toolbar]:order-last [&_.tiptap-toolbar]:border-t! [&_.tiptap-toolbar]:border-b-0!'
      />
      {createPortal(
        <div
          onKeyDownCapture={(event) => {
            // 工具栏的菜单导航会拦截 Tab 和 Enter，保留按钮原生聚焦与激活。
            if (
              (event.key === 'Tab' || event.key === 'Enter') &&
              event.target instanceof HTMLButtonElement &&
              event.target.closest('[role=toolbar]')
            )
              event.stopPropagation()
          }}
        >
          <SimpleEditor
            content={content}
            onChange={onChange}
            toolbar={expanded ? undefined : toolbar}
          />
        </div>,
        host,
      )}
      <Dialog open={expanded} onOpenChange={setExpanded}>
        <DialogContent
          className='max-h-[92dvh] gap-4 sm:max-w-[min(60rem,94vw)]'
          style={{ animationDuration: `${reduce ? 0 : DURATION.fast}s` }}
          onOpenAutoFocus={(event) => {
            event.preventDefault()

            host
              .querySelector<HTMLElement>('[contenteditable=true]')
              ?.focus({ preventScroll: true })
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            triggerRef.current?.focus({ preventScroll: true })
          }}
        >
          <DialogTitle>{label}</DialogTitle>
          <DialogDescription className='sr-only'>
            放大编辑{label}
          </DialogDescription>
          <div
            ref={expanded ? mount : undefined}
            className='min-w-0 [&_.simple-editor-wrapper]:h-[min(68dvh,36rem)]!'
          />
        </DialogContent>
      </Dialog>
    </>
  )
}
