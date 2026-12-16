import { formatProfileDate } from '../../utils'

export function ReadonlyField({
  label,
  value,
}: {
  label: string
  value?: string
}) {
  return (
    <div className='flex flex-wrap items-baseline justify-between gap-x-3'>
      <dt className='text-muted-foreground'>{label}</dt>
      <dd className='text-foreground/80'>{formatProfileDate(value)}</dd>
    </div>
  )
}
