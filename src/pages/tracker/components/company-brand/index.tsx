import { Building2, ImagePlus, Search, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Spinner } from '@/components/ui/spinner'
import { useDelayedBusy } from '@/hooks/timing/use-delayed-busy'
import { companyImage } from '@/modules/tracker/public/company-brand'
import { parseDomain } from '@/modules/tracker/domain/process/company-brand'
import {
  getTrackerAccountScope,
  isTrackerAccountScopeCurrent,
} from '@/store/tracker/account-scope'
import type { JobApplication } from '@/modules/tracker/contracts/jobs'
import { cn } from '@/lib/utils'
import { CompanyLogo } from '../company-logo'
import { useBrandSearch } from '../../hooks/use-brand-search'
import useTrackerStore from '../../store'
import { thumbnail } from './thumbnail'

interface BrandProps {
  job?: JobApplication
  company?: string
  companyId?: string | null
  logo?: string | null
  onChange?: (value: string) => void
  className: string
}

export function CompanyBrand(props: BrandProps) {
  const company = props.job?.company ?? props.company ?? ''
  const id = props.job?.tracker_company_id ?? props.companyId
  const logo = props.job?.company_logo ?? props.logo

  if (!company.trim())
    return (
      <span
        className={cn(
          'grid place-items-center bg-muted text-muted-foreground',
          props.className,
        )}
      >
        <Building2 aria-hidden className='size-1/2' />
      </span>
    )

  return (
    <Editor
      key={id || company}
      {...props}
      company={company}
      companyId={id}
      logo={logo}
    />
  )
}

function Editor({
  company,
  companyId,
  logo,
  onChange,
  className,
}: BrandProps & { company: string }) {
  const [open, setOpen] = useState(false)
  const [term, setTerm] = useState(company)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const lookup = useBrandSearch(term, open)
  const domain = parseDomain(term)
  const busy = useDelayedBusy(saving || lookup.busy)

  async function change(input: File | string) {
    const scope = getTrackerAccountScope()

    setSaving(true)
    setError('')

    try {
      const value = typeof input === 'string' ? input : await thumbnail(input)

      if (!isTrackerAccountScopeCurrent(scope)) return
      if (companyId)
        await useTrackerStore.getState().saveCompanyLogo(companyId, value)
      if (!isTrackerAccountScopeCurrent(scope)) return

      onChange?.(value)
      setOpen(false)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '标志保存失败，请重试')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)

        if (next) {
          setTerm(company)
          setError('')
        }
      }}
    >
      <PopoverTrigger asChild>
        <button
          type='button'
          className={cn(
            'grid cursor-pointer place-items-center outline-none hover:ring-2 hover:ring-border focus-visible:ring-2 focus-visible:ring-ring',
            className,
          )}
          aria-label={'更换' + company + '的公司标志'}
        >
          <CompanyLogo
            company={company}
            logo={logo ?? null}
            icon={Building2}
            imgClassName='size-full rounded-[inherit]'
            letterClassName='text-xl'
          />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align='start'
        aria-label='更换公司标志'
        className='w-80 max-w-[calc(100vw-2rem)] gap-3 rounded-xl'
        aria-busy={saving || lookup.busy}
      >
        <div className='flex items-center justify-between gap-2 font-medium'>
          <span className='truncate'>{company}</span>
          {busy && <Spinner className='size-4 shrink-0' />}
        </div>
        {companyId && (
          <p className='text-xs text-muted-foreground'>
            更改会同步到这家公司的所有职位。
          </p>
        )}
        {logo?.startsWith('domain:') && (
          <p className='truncate text-xs'>当前域名 {logo.slice(7)}</p>
        )}
        <div className='flex gap-2'>
          <Input
            aria-label='公司名称或官网域名'
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) return

              event.preventDefault()

              if (saving) return
              if (domain) change('domain:' + domain)
              else if (lookup.enabled) lookup.search()
            }}
          />
          {domain ? (
            <Button
              type='button'
              disabled={saving}
              onClick={() => change('domain:' + domain)}
            >
              使用域名
            </Button>
          ) : (
            <Button
              type='button'
              disabled={saving || !lookup.enabled || lookup.busy}
              onClick={lookup.search}
              size='icon'
              aria-label='用公司名搜索 Brandfetch'
            >
              <Search />
            </Button>
          )}
        </div>
        {lookup.enabled && !domain && (
          <p className='text-xs text-muted-foreground'>
            搜索会将公司名发送给 Brandfetch。
          </p>
        )}
        {lookup.message && (
          <span role='status' className='text-xs text-muted-foreground'>
            {lookup.message}
          </span>
        )}
        {lookup.matches?.map((match) => (
          <Button
            key={match.domain}
            type='button'
            disabled={saving}
            variant='ghost'
            className='h-auto justify-start px-1.5'
            onClick={() => change('domain:' + match.domain)}
          >
            <span className='size-7 shrink-0 rounded'>
              <CompanyLogo
                logo={match.icon || 'domain:' + match.domain}
                company={match.name}
                icon={Building2}
                imgClassName='size-full rounded'
              />
            </span>
            <span className='grid truncate text-left'>
              <span className='truncate'>{match.name}</span>
              <span className='truncate text-xs text-muted-foreground'>
                {match.domain}
              </span>
            </span>
          </Button>
        ))}
        <div className='flex justify-between gap-1 border-t pt-2'>
          <input
            ref={fileRef}
            type='file'
            hidden
            accept='image/png,image/jpeg,image/webp'
            onChange={(event) => {
              const chosen = event.target.files?.[0]

              event.target.value = ''

              if (chosen) change(chosen)
            }}
          />
          <Button
            type='button'
            disabled={saving}
            variant='ghost'
            size='sm'
            onClick={() => fileRef.current?.click()}
          >
            <ImagePlus />
            上传图片
          </Button>
          {companyImage(company, logo) && (
            <Button
              type='button'
              disabled={saving}
              variant='ghost'
              size='sm'
              onClick={() => change('none')}
            >
              <X />
              移除标志
            </Button>
          )}
        </div>
        {error && (
          <p role='alert' className='text-sm text-destructive'>
            {error}
          </p>
        )}
      </PopoverContent>
    </Popover>
  )
}
