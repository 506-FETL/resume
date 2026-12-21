import type { LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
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
  const [failed, setFailed] = useState(false)

  // 切换到新的 logo 地址时重置失败态
  useEffect(() => {
    setFailed(false)
  }, [logo])

  if (!logo || failed) {
    const [letter] = company.trim()

    if (!letter) return <Icon className={cn('size-4', iconClassName)} />

    const hash = Array.from(company).reduce(
      (sum, char) => sum + char.charCodeAt(0),
      0,
    )

    return (
      <span
        aria-hidden
        className={cn(
          'grid size-full place-items-center rounded-[inherit] text-[15px] font-semibold dark:brightness-85',
          inks[hash % inks.length],
          letterClassName,
        )}
      >
        {letter.toUpperCase()}
      </span>
    )
  }

  return (
    <img
      src={logo}
      loading='lazy'
      decoding='async'
      alt={company}
      className={cn('size-5 object-contain', imgClassName)}
      onError={() => setFailed(true)}
    />
  )
}
