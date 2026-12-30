import { Search } from 'lucide-react'
import { type KeyboardEvent, useMemo, useRef } from 'react'
import type { TrackerCompanyOption } from '@/modules/tracker/contracts/reads'
import { useBrandSearch } from '../../../hooks/use-brand-search'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { useDelayedBusy } from '@/hooks/timing/use-delayed-busy'

export interface CompanyChoice extends TrackerCompanyOption {
  domain?: string
  preview?: string | null
}

export function useBrandOptions(query: string, open: boolean, inputId: string) {
  const lookup = useBrandSearch(query, open)
  const busy = useDelayedBusy(lookup.busy)
  const buttonRef = useRef<HTMLButtonElement>(null)

  // 弹层渲染在表单外，按 Tab 时先访问主动搜索，再按原表单顺序移动。
  function focusSearch(event: KeyboardEvent<HTMLInputElement>) {
    if (
      event.key !== 'Tab' ||
      event.shiftKey ||
      !buttonRef.current ||
      buttonRef.current.disabled
    )
      return

    event.preventDefault()
    buttonRef.current.focus({ preventScroll: true })
  }

  function focusInput() {
    document.getElementById(inputId)?.focus({ preventScroll: true })
  }

  const options = useMemo<CompanyChoice[]>(
    () =>
      (lookup.matches ?? []).map(({ domain, name, icon }) => ({
        name,
        domain,
        id: 'domain:' + domain,
        logo: 'domain:' + domain,
        preview: icon,
      })),
    [lookup.matches],
  )

  const search = lookup.enabled && (
    <div className='border-t p-1'>
      <Button
        ref={buttonRef}
        type='button'
        size='sm'
        variant='ghost'
        className='w-full justify-start text-xs'
        disabled={lookup.busy}
        aria-busy={lookup.busy}
        onMouseDown={(event) => event.preventDefault()}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.stopPropagation()
          if (event.key === 'Tab' || event.key === 'Escape') focusInput()
          if (event.key === 'Tab' && event.shiftKey) event.preventDefault()
        }}
        onClick={() => {
          focusInput()
          lookup.search()
        }}
      >
        {busy ? <Spinner /> : <Search />}
        {lookup.message || '用公司名搜索 Brandfetch'}
      </Button>
    </div>
  )

  return { options, search, focusSearch }
}
