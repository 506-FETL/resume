import { useRef, useState } from 'react'
import type { CreationEntry, OpenCreation } from '../types'

export function useCreationDialog() {
  const [open, setOpen] = useState(false)
  const [entry, setEntry] = useState<CreationEntry>('choose')
  const returnFocusRef = useRef<HTMLButtonElement | null>(null)

  const openCreate: OpenCreation = (event, next = 'choose') => {
    returnFocusRef.current = event.currentTarget
    setEntry(next)
    setOpen(true)
  }

  return {
    openCreate,
    dialogProps: { open, entry, onOpenChange: setOpen, returnFocusRef },
  }
}
