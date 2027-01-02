import { Server } from 'lucide-react'
import { cn } from '@/lib/utils'
import { providerOptions } from './const'

export function ProviderIcon({
  baseUrl,
  className,
}: {
  baseUrl?: string
  className?: string
}) {
  const mark = providerOptions.find((item) => item.baseUrl === baseUrl)?.brand
  const size = cn('size-5 shrink-0', className)

  if (baseUrl === undefined)
    return <img alt='' className={size} src='/favicon.svg' />

  if (!mark)
    return <Server aria-hidden className={cn(size, 'text-muted-foreground')} />

  return <img alt='' className={cn(size, mark.style)} src={mark.src} />
}
