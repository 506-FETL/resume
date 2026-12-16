import { NotebookPen } from 'lucide-react'
import './icon.css'

export default function SourceIcon({
  type,
  label,
}: {
  type: string
  label: string
}) {
  if (type === 'paste') {
    return (
      <span aria-hidden className='archive-icon'>
        <span className='grid size-9 place-items-center rounded-lg border border-border/75 bg-muted/50 text-foreground/70'>
          <NotebookPen className='size-[19px]' strokeWidth={1.7} />
        </span>
      </span>
    )
  }

  return (
    <span aria-hidden className='archive-icon' data-format={type}>
      <span className='archive-document'>
        <span className='archive-format'>{label}</span>
      </span>
    </span>
  )
}
