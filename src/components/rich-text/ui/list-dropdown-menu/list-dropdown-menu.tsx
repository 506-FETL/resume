import type { Editor } from '@tiptap/react'
// --- UI Primitives ---
import type { ButtonProps } from '@/components/rich-text/ui-primitive/button'
import type { ListType } from '@/components/rich-text/ui/list-button'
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
import { ListButton } from '@/components/rich-text/ui/list-button'
// --- Hooks ---
import { useTiptapEditor } from '@/components/rich-text/hooks/use-tiptap-editor'
import { useListDropdownMenu } from './use-list-dropdown-menu'

export interface ListDropdownMenuProps extends Omit<ButtonProps, 'type'> {
  /**
   * The Tiptap editor instance.
   */
  editor?: Editor
  /**
   * The list types to display in the dropdown.
   */
  types?: ListType[]
  /**
   * Whether the dropdown should be hidden when no list types are available
   * @default false
   */
  hideWhenUnavailable?: boolean
  /**
   * Callback for when the dropdown opens or closes
   */
  onOpenChange?: (isOpen: boolean) => void
  /**
   * Whether to render the dropdown menu in a portal
   * @default false
   */
  portal?: boolean
}

export function ListDropdownMenu({
  editor: providedEditor,
  types = ['bulletList', 'orderedList', 'taskList'],
  hideWhenUnavailable = false,
  onOpenChange,
  portal = false,
  ...props
}: ListDropdownMenuProps) {
  const { editor } = useTiptapEditor(providedEditor)
  const [isOpen, setIsOpen] = React.useState(false)

  const { filteredLists, canToggle, isActive, isVisible, Icon } =
    useListDropdownMenu({
      editor,
      types,
      hideWhenUnavailable,
    })

  const handleOnOpenChange = React.useCallback(
    (open: boolean) => {
      setIsOpen(open)
      onOpenChange?.(open)
    },
    [onOpenChange],
  )

  if (!isVisible || !editor || !editor.isEditable) {
    return null
  }

  return (
    <DropdownMenu open={isOpen} onOpenChange={handleOnOpenChange}>
      <DropdownMenuTrigger asChild>
        <Button
          type='button'
          data-style='ghost'
          data-active-state={isActive ? 'on' : 'off'}
          role='button'
          tabIndex={-1}
          disabled={!canToggle}
          data-disabled={!canToggle}
          aria-label='设置列表格式'
          {...props}
        >
          <Icon className='tiptap-button-icon' />
          <ChevronDownIcon className='tiptap-button-dropdown-small' />
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align='start' portal={portal}>
        <Card>
          <CardBody>
            <DropdownMenuGroup>
              <ButtonGroup>
                {filteredLists.map((option) => (
                  <DropdownMenuItem key={option.type} asChild>
                    <ListButton
                      editor={editor}
                      type={option.type}
                      text={option.label}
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

export default ListDropdownMenu
