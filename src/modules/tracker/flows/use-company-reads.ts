import { useMemo, useSyncExternalStore } from 'react'
import { companyOptionsQuery, companyHintQuery } from '../store/companies'
import { useQuery, useInfiniteQuery } from '@tanstack/react-query'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'
import {
  companyFactsQuery,
  companyMembersQuery,
  groupFactsQuery,
} from '@/modules/tracker/store/company-reads'
import {
  getTrackerAccountScope,
  subscribeTrackerAccountScope,
} from '@/modules/tracker/store/account-scope'

function useAccount() {
  return useSyncExternalStore(
    subscribeTrackerAccountScope,
    getTrackerAccountScope,
  )
}

export function useCompanyFacts(id: string, enabled: boolean) {
  const scope = useAccount()

  const { data, error } = useQuery({
    ...companyFactsQuery(scope, id),
    enabled: enabled && !!scope.userId,
  })

  if (!enabled || !scope.userId) return

  return { data, error: error ? getTrackerErrorMessage(error) : undefined }
}

export function useCompanyMembers(id: string, enabled: boolean) {
  const scope = useAccount()

  const { data, error } = useQuery({
    ...companyMembersQuery(scope, id),
    enabled: enabled && !!scope.userId,
  })

  if (!enabled || !scope.userId) return

  return { data, error: error ? getTrackerErrorMessage(error) : undefined }
}

export function useCompanyOptions(open: boolean) {
  const scope = useAccount()

  const { data, isFetching, error, hasNextPage, fetchNextPage } =
    useInfiniteQuery({
      ...companyOptionsQuery(scope),
      enabled: open && !!scope.userId,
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
  const scope = useAccount()

  const { data } = useQuery({
    ...companyHintQuery(scope, ids),
    enabled: open && !!scope.userId && ids.length > 0,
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
