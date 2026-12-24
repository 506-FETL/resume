import { Search } from 'lucide-react'
import { useMemo } from 'react'
import type { TrackerCompanyOption } from '@/modules/tracker/contracts/reads'
import { useBrandSearch } from '../../../hooks/use-brand-search'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { useDelayedBusy } from '@/hooks/timing/use-delayed-busy'

export interface CompanyChoice extends TrackerCompanyOption {
  domain?: string
  preview?: string | null
}

export function useBrandOptions(query: string, open: boolean) {
  const lookup = useBrandSearch(query, open)
  const busy = useDelayedBusy(lookup.busy)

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
        type='button'
        size='sm'
        variant='ghost'
        className='w-full justify-start text-xs'
        disabled={lookup.busy}
        aria-busy={lookup.busy}
        onMouseDown={(event) => event.preventDefault()}
        onClick={lookup.search}
      >
        {busy ? <Spinner /> : <Search />}
        {lookup.message || '用公司名搜索 Brandfetch'}
      </Button>
    </div>
  )

  return { options, search }
}
