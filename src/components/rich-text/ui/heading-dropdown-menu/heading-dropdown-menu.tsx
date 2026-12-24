// --- UI Primitives ---
import type { ButtonProps } from '@/components/rich-text/ui-primitive/button'
import type { UseHeadingDropdownMenuConfig } from './use-heading-dropdown-menu'
import * as React from 'react'

// --- Icons ---
import { ChevronDownIcon } from '@/components/rich-text/icons/chevron-down-icon'
import { Button, ButtonGroup } from '@/components/rich-text/ui-primitive/button'
import { Card, CardBody } from '@/components/rich-text/ui-primitive/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/rich-text/ui-primitive/dropdown-menu'
// --- Tiptap UI ---
import { HeadingButton } from '@/components/rich-text/ui/heading-button'
import { useHeadingDropdownMenu } from './use-heading-dropdown-menu'
// --- Hooks ---
import { useTiptapEditor } from '@/components/rich-text/hooks/use-tiptap-editor'

export interface HeadingDropdownMenuProps
  extends Omit<ButtonProps, 'type'>, UseHeadingDropdownMenuConfig {
  /**
   * Whether to render the dropdown menu in a portal
   * @default false
   */
  portal?: boolean
  /**
   * Callback for when the dropdown opens or closes
   */
  onOpenChange?: (isOpen: boolean) => void
}

/**
 * Dropdown menu component for selecting heading levels in a Tiptap editor.
 *
 * For custom dropdown implementations, use the `useHeadingDropdownMenu` hook instead.
 */
export function HeadingDropdownMenu({
  ref,
  editor: providedEditor,
  levels = [1, 2, 3, 4, 5, 6],
  hideWhenUnavailable = false,
  portal = false,
  onOpenChange,
  ...buttonProps
}: HeadingDropdownMenuProps & {
  ref?: React.RefObject<HTMLButtonElement | null>
}) {
  const { editor } = useTiptapEditor(providedEditor)
  const [isOpen, setIsOpen] = React.useState(false)

  const { isVisible, isActive, canToggle, Icon } = useHeadingDropdownMenu({
    editor,
    levels,
    hideWhenUnavailable,
  })

  const handleOpenChange = React.useCallback(
    (open: boolean) => {
      if (!editor || !canToggle) return

      setIsOpen(open)
      onOpenChange?.(open)
    },
    [canToggle, editor, onOpenChange],
  )

  if (!isVisible) {
    return null
  }

  return (
    <DropdownMenu open={isOpen} onOpenChange={handleOpenChange}>
      <DropdownMenuTrigger asChild>
        <Button
          type='button'
          data-style='ghost'
          data-active-state={isActive ? 'on' : 'off'}
          role='button'
          tabIndex={-1}
          disabled={!canToggle}
          data-disabled={!canToggle}
          aria-label='设置标题级别'
          aria-pressed={isActive}
          {...buttonProps}
          ref={ref}
        >
          <Icon className='tiptap-button-icon' />
          <ChevronDownIcon className='tiptap-button-dropdown-small' />
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align='start'
        portal={portal}
        onInteractOutside={(e) => {
          // Prevent closing when clicking on the trigger button
          const target = e.target as HTMLElement

          if (target.closest('[role="button"]')) {
            e.preventDefault()
          }
        }}
      >
        <Card>
          <CardBody>
            <DropdownMenuGroup>
              <ButtonGroup>
                {levels.map((level) => (
                  <DropdownMenuItem key={`heading-${level}`} asChild>
                    <HeadingButton
                      editor={editor}
                      level={level}
                      text={`${level} 级标题`}
                    />
                  </DropdownMenuItem>
                ))}
              </ButtonGroup>
            </DropdownMenuGroup>
          </CardBody>
        </Card>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

HeadingDropdownMenu.displayName = 'HeadingDropdownMenu'

export default HeadingDropdownMenu
