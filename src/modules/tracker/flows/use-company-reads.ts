import { useMemo } from 'react'
import { companyOptionsQuery, companyHintQuery } from '../store/companies'
import { useQuery, useInfiniteQuery } from '@tanstack/react-query'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'
import {
  companyFactsQuery,
  companyMembersQuery,
  groupFactsQuery,
} from '@/modules/tracker/store/company-reads'
import useUserStore from '@/modules/identity/store'

function useAccount() {
  return useUserStore((s) => s.currentUser?.id ?? null)
}

export function useCompanyFacts(id: string, enabled: boolean) {
  const owner = useAccount()

  const { data, error } = useQuery({
    ...companyFactsQuery(owner, id),
    enabled: enabled && !!owner,
  })

  if (!enabled || !owner) return

  return { data, error: error ? getTrackerErrorMessage(error) : undefined }
}

export function useCompanyMembers(id: string, enabled: boolean) {
  const owner = useAccount()

  const { data, error } = useQuery({
    ...companyMembersQuery(owner, id),
    enabled: enabled && !!owner,
  })

  if (!enabled || !owner) return

  return { data, error: error ? getTrackerErrorMessage(error) : undefined }
}

export function useCompanyOptions(open: boolean, keyword = '') {
  const owner = useAccount()

  const { data, isFetching, error, hasNextPage, fetchNextPage } =
    useInfiniteQuery({
      ...companyOptionsQuery(owner, keyword),
      enabled: open && !!owner,
    })

  return {
    companies: useMemo(
      () => data?.pages.flatMap((page) => page.companies) ?? [],
      [data],
    ),
    initialized: !!data,
    companiesLoading: isFetching,
    companiesError: error ? getTrackerErrorMessage(error) : null,
    nextName: data?.pages.at(-1)?.nextName,
    complete: !!data && !hasNextPage,
    loadCompanies: () => fetchNextPage({ cancelRefetch: false }),
  }
}

export function useCompanyHints(ids: string[], open: boolean) {
  const owner = useAccount()

  const { data } = useQuery({
    ...companyHintQuery(owner, ids),
    enabled: open && !!owner && ids.length > 0,
  })

  return data ?? {}
}

export function useCompanyGroups(
  rows: { tracker_company_id: string }[],
  grouped: boolean,
) {
  const ids = grouped
    ? [...new Set(rows.map((job) => job.tracker_company_id))]
    : []

  return useQuery(groupFactsQuery(useAccount(), ids))
}
