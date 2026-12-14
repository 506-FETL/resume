export type RendererVariant = 'before' | 'after'

export interface FieldRendererProps<T = unknown> {
  value: T
  variant?: RendererVariant
}

export function EmptyValue() {
  return <span className='text-muted-foreground/50 italic text-xs'>空</span>
}
