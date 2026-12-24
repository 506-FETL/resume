import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Fragment } from 'react'
import { useBreadcrumbs } from '@/app/navigation/hooks/use-breadcrumbs'
import { cn } from '@/lib/utils'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'

export const headerRow =
  'relative flex w-full min-w-0 items-center gap-1 px-2 sm:px-4 lg:gap-2'

export function HeaderCrumbs({ pending = false }: { pending?: boolean }) {
  const crumbs = useBreadcrumbs()

  return (
    <Breadcrumb className='flex min-h-9 min-w-0 items-center'>
      <BreadcrumbList className='flex-nowrap'>
        {crumbs.map((crumb, idx) => (
          <Fragment key={crumb.href}>
            <BreadcrumbItem
              className={cn('min-w-0', idx > 0 && 'hidden md:block')}
            >
              {idx === crumbs.length - 1 ? (
                <BreadcrumbPage className='truncate'>
                  {crumb.label}
                </BreadcrumbPage>
              ) : pending ? (
                <span className='flex min-h-9 items-center gap-1 whitespace-nowrap'>
                  <ArrowLeft className='size-3.5 md:hidden' aria-hidden />
                  {crumb.label}
                </span>
              ) : (
                <BreadcrumbLink asChild>
                  <Link
                    to={crumb.href}
                    className='flex min-h-9 items-center gap-1 whitespace-nowrap'
                  >
                    <ArrowLeft className='size-3.5 md:hidden' aria-hidden />
                    {crumb.label}
                  </Link>
                </BreadcrumbLink>
              )}
            </BreadcrumbItem>
            {idx < crumbs.length - 1 && (
              <BreadcrumbSeparator className='hidden md:block' />
            )}
          </Fragment>
        ))}
      </BreadcrumbList>
    </Breadcrumb>
  )
}
