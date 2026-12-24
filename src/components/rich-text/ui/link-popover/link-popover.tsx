'use client'

import type { Editor } from '@tiptap/react'
// --- UI Primitives ---
import type { ButtonProps } from '@/components/rich-text/ui-primitive/button'

// --- Tiptap UI ---
import type { UseLinkPopoverConfig } from './use-link-popover'
import * as React from 'react'

// --- Icons ---
import { CornerDownLeftIcon } from '@/components/rich-text/icons/corner-down-left-icon'
import { ExternalLinkIcon } from '@/components/rich-text/icons/external-link-icon'
import { LinkIcon } from '@/components/rich-text/icons/link-icon'
import { TrashIcon } from '@/components/rich-text/icons/trash-icon'
import { Button, ButtonGroup } from '@/components/rich-text/ui-primitive/button'
import {
  Card,
  CardBody,
  CardItemGroup,
} from '@/components/rich-text/ui-primitive/card'
import { Input, InputGroup } from '@/components/rich-text/ui-primitive/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/rich-text/ui-primitive/popover'
import { Separator } from '@/components/rich-text/ui-primitive/separator'
import { useLinkPopover } from './use-link-popover'
// --- Hooks ---
import { useIsMobile } from '@/hooks/viewport/use-mobile'
import { useTiptapEditor } from '@/components/rich-text/hooks/use-tiptap-editor'

export interface LinkMainProps {
  /**
   * The URL to set for the link.
   */
  url: string
  /**
   * Function to update the URL state.
   */
  setUrl: React.Dispatch<React.SetStateAction<string | null>>
  /**
   * Function to set the link in the editor.
   */
  setLink: () => void
  /**
   * Function to remove the link from the editor.
   */
  removeLink: () => void
  /**
   * Function to open the link.
   */
  openLink: () => void
  /**
   * Whether the link is currently active in the editor.
   */
  isActive: boolean
}

export interface LinkPopoverProps
  extends Omit<ButtonProps, 'type'>, UseLinkPopoverConfig {
  /**
   * Callback for when the popover opens or closes.
   */
  onOpenChange?: (isOpen: boolean) => void
  /**
   * Whether to automatically open the popover when a link is active.
   * @default true
   */
  autoOpenOnLinkActive?: boolean
}

/**
 * Link button component for triggering the link popover
 */
export function LinkButton({
  ref,
  className,
  children,
  ...props
}: ButtonProps & { ref?: React.RefObject<HTMLButtonElement | null> }) {
  return (
    <Button
      type='button'
      className={className}
      data-style='ghost'
      role='button'
      tabIndex={-1}
      aria-label='链接'
      ref={ref}
      {...props}
    >
      {children || <LinkIcon className='tiptap-button-icon' />}
    </Button>
  )
}

LinkButton.displayName = 'LinkButton'

/**
 * Main content component for the link popover
 */
const LinkMain: React.FC<LinkMainProps> = ({
  url,
  setUrl,
  setLink,
  removeLink,
  openLink,
  isActive,
}) => {
  const isMobile = useIsMobile()

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      setLink()
    }
  }

  return (
    <Card
      style={{
        ...(isMobile ? { boxShadow: 'none', border: 0 } : {}),
      }}
    >
      <CardBody
        style={{
          ...(isMobile ? { padding: 0 } : {}),
        }}
      >
        <CardItemGroup orientation='horizontal'>
          <InputGroup>
            <Input
              type='url'
              aria-label='链接地址'
              placeholder='粘贴链接地址'
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={handleKeyDown}
              autoFocus
              autoComplete='off'
              autoCorrect='off'
              autoCapitalize='off'
            />
          </InputGroup>

          <ButtonGroup orientation='horizontal'>
            <Button
              type='button'
              onClick={setLink}
              aria-label='应用链接'
              disabled={!url && !isActive}
              data-style='ghost'
            >
              <CornerDownLeftIcon className='tiptap-button-icon' />
            </Button>
          </ButtonGroup>

          <Separator />

          <ButtonGroup orientation='horizontal'>
            <Button
              type='button'
              onClick={() => openLink()}
              aria-label='打开链接'
              disabled={!url && !isActive}
              data-style='ghost'
            >
              <ExternalLinkIcon className='tiptap-button-icon' />
            </Button>

            <Button
              type='button'
              onClick={removeLink}
              aria-label='移除链接'
              disabled={!url && !isActive}
              data-style='ghost'
            >
              <TrashIcon className='tiptap-button-icon' />
            </Button>
          </ButtonGroup>
        </CardItemGroup>
      </CardBody>
    </Card>
  )
}

/**
 * Link content component for standalone use
 */
export const LinkContent: React.FC<{
  editor?: Editor | null
}> = ({ editor }) => {
  const linkPopover = useLinkPopover({
    editor,
  })

  return <LinkMain {...linkPopover} />
}

/**
 * Link popover component for Tiptap editors.
 *
 * For custom popover implementations, use the `useLinkPopover` hook instead.
 */
export function LinkPopover({
  ref,
  editor: providedEditor,
  hideWhenUnavailable = false,
  onSetLink,
  onOpenChange,
  autoOpenOnLinkActive = true,
  onClick,
  children,
  ...buttonProps
}: LinkPopoverProps & { ref?: React.RefObject<HTMLButtonElement | null> }) {
  const { editor } = useTiptapEditor(providedEditor)
  const [isOpen, setIsOpen] = React.useState(false)

  const {
    isVisible,
    canSet,
    isActive,
    url,
    setUrl,
    setLink,
    removeLink,
    openLink,
    label,
    Icon,
  } = useLinkPopover({
    editor,
    hideWhenUnavailable,
    onSetLink,
  })

  const handleOnOpenChange = React.useCallback(
    (nextIsOpen: boolean) => {
      setIsOpen(nextIsOpen)
      onOpenChange?.(nextIsOpen)
    },
    [onOpenChange],
  )

  const handleSetLink = React.useCallback(() => {
    setLink()
    setIsOpen(false)
  }, [setLink])

  const handleClick = React.useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      onClick?.(event)

      if (event.defaultPrevented) return

      setIsOpen(!isOpen)
    },
    [onClick, isOpen],
  )

  React.useEffect(() => {
    if (autoOpenOnLinkActive && isActive) {
      setIsOpen(true)
    }
  }, [autoOpenOnLinkActive, isActive])

  if (!isVisible) {
    return null
  }

  return (
    <Popover open={isOpen} onOpenChange={handleOnOpenChange}>
      <PopoverTrigger asChild>
        <LinkButton
          disabled={!canSet}
          data-active-state={isActive ? 'on' : 'off'}
          data-disabled={!canSet}
          aria-label={label}
          aria-pressed={isActive}
          onClick={handleClick}
          {...buttonProps}
          ref={ref}
        >
          {children ?? <Icon className='tiptap-button-icon' />}
        </LinkButton>
      </PopoverTrigger>

      <PopoverContent>
        <LinkMain
          url={url}
          setUrl={setUrl}
          setLink={handleSetLink}
          removeLink={removeLink}
          openLink={openLink}
          isActive={isActive}
        />
      </PopoverContent>
    </Popover>
  )
}

LinkPopover.displayName = 'LinkPopover'

export default LinkPopover
