import type { LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { companyImage } from '@/modules/tracker/public/company-brand'
import { cn } from '@/lib/utils'

interface CompanyLogoProps {
  logo: string | null
  company: string
  icon: LucideIcon
  imgClassName?: string
  iconClassName?: string
  letterClassName?: string
}

const inks = [
  'bg-[#e5ebf5] text-[#3f577c]',
  'bg-[#eee8dc] text-[#735c35]',
  'bg-[#dfece7] text-[#315e53]',
  'bg-[#f3e5e2] text-[#864d47]',
  'bg-[#eae7f1] text-[#5e5077]',
]

export function CompanyLogo({
  logo,
  company,
  icon: Icon,
  imgClassName,
  iconClassName,
  letterClassName,
}: CompanyLogoProps) {
  const src = companyImage(company, logo)
  const [loaded, setLoaded] = useState<string | null>(null)

  const [letter] = Array.from(company.trim())

  const hash = Array.from(company).reduce(
    (sum, char) => sum + char.charCodeAt(0),
    0,
  )

  if (!letter && !src) return <Icon className={cn('size-4', iconClassName)} />

  return (
    <span className='relative grid size-full place-items-center rounded-[inherit]'>
      {(!src || loaded !== src) && (
        <span
          aria-hidden
          className={cn(
            'grid size-full place-items-center rounded-[inherit] text-[15px] font-semibold dark:brightness-85',
            inks[hash % inks.length],
            letterClassName,
          )}
        >
          {letter?.toUpperCase()}
        </span>
      )}
      {src && (
        <img
          key={src}
          src={src}
          referrerPolicy='origin'
          loading='lazy'
          decoding='async'
          draggable={false}
          alt=''
          className={cn(
            'absolute size-full rounded-[inherit] object-contain',
            imgClassName,
            loaded !== src && 'opacity-0',
          )}
          onLoad={() => setLoaded(src)}
          onError={() => setLoaded(null)}
        />
      )}
    </span>
  )
}
