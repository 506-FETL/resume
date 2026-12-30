import { Building2, Plus } from 'lucide-react'
import { CompanyLogo } from '../../company-logo'
import type { CompanyChoice } from './use-brand-options'

function OptionLogo({ company }: { company: CompanyChoice }) {
  return (
    <span className='size-6 shrink-0 rounded'>
      <CompanyLogo
        company={company.name}
        logo={company.preview ?? company.logo ?? null}
        icon={Building2}
        imgClassName='size-full rounded'
        letterClassName='text-xs'
      />
    </span>
  )
}

export function CompanyLabel({
  company,
  sameName,
  hints,
  duplicates,
}: {
  company: CompanyChoice
  sameName: boolean
  hints: Record<string, string | null>
  duplicates: Set<string>
}) {
  return (
    <>
      {company.id && <OptionLogo company={company} />}
      {company.id ? (
        <span className='flex min-w-0 flex-col gap-0.5'>
          <span className='truncate'>{company.name}</span>
          {company.domain ? (
            <span className='text-xs text-muted-foreground'>
              {company.domain}
            </span>
          ) : (
            duplicates.has(company.name) && (
              <span className='flex gap-1 text-xs text-muted-foreground'>
                <span className='truncate'>
                  {hints[company.id] ??
                    (hints[company.id] === null ? '暂无职位' : '公司编号')}
                </span>
                <span className='shrink-0'>· {company.id.slice(0, 6)}</span>
              </span>
            )
          )}
        </span>
      ) : (
        <>
          <Plus aria-hidden className='shrink-0' />
          <span className='min-w-0 wrap-anywhere'>
            {sameName ? '新建同名公司' : '新建公司'}“{company.name}”
          </span>
        </>
      )}
    </>
  )
}
