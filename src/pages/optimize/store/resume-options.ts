import { infiniteQueryOptions, useInfiniteQuery } from '@tanstack/react-query'
import {
  refreshQueries,
  workspaceQueryClient as client,
} from '@/lib/data/query-client'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import useUserStore from '@/modules/identity/store'
import { getErrorMessage } from '@/utils/error'
import {
  readAtsResumePage,
  readMissingOptionScores,
  type AtsResumeOption,
  type OptionScore,
  type ResumeSource,
} from './picker-queries'

const currentOwner = () => useUserStore.getState().currentUser?.id ?? null

export function resumeOptionQuery(
  source: ResumeSource,
  owner = currentOwner(),
) {
  return infiniteQueryOptions({
    queryKey: ['ats-options', source, owner],
    networkMode: source === 'offline' ? 'always' : 'online',
    initialPageParam: 0,
    queryFn: ({
      pageParam,
    }): Promise<{ items: AtsResumeOption[]; hasMore: boolean }> =>
      readAtsResumePage(source, owner, pageParam),
    getNextPageParam: (last, pages) =>
      last.hasMore
        ? pages.reduce((sum, page) => sum + page.items.length, 0)
        : undefined,
  })
}

export function useResumePage(
  source: ResumeSource,
  owner: string | null,
  enabled: boolean,
) {
  const query = useInfiniteQuery(
    { ...resumeOptionQuery(source, owner), enabled },
    client,
  )

  return {
    items: query.data?.pages.flatMap((page) => page.items) ?? [],
    ready: !!query.data,
    loading: query.isFetching,
    error: query.error
      ? getErrorMessage(query.error, '简历列表加载失败')
      : null,
    hasMore: query.hasNextPage,
    more: () =>
      query.isRefetchError
        ? query.refetch()
        : query.fetchNextPage({ cancelRefetch: false }),
  }
}

export function findResumeOption(id: string, source: ResumeSource) {
  const { queryKey } = resumeOptionQuery(source)
  const state = client.getQueryState(queryKey)

  if (state?.isInvalidated) return

  return state?.data?.pages
    .flatMap((page) => page.items)
    .find((item) => item.resume_id === id)
}

function patchScores(patch: (item: AtsResumeOption) => AtsResumeOption) {
  const { queryKey } = resumeOptionQuery('online')

  client.setQueryData(
    queryKey,
    (data) =>
      data && {
        ...data,
        pages: data.pages.map((page) => ({
          ...page,
          items: page.items.map(patch),
        })),
      },
  )
}

export function rememberOptionScore(id: string, score: OptionScore) {
  const { queryKey } = resumeOptionQuery('online')

  // 检测完成时，旧请求还可能带回此前的未检测状态。
  if (client.isFetching({ queryKey })) refreshQueries({ queryKey })

  patchScores((item) =>
    item.resume_id === id ? { ...item, report: score } : item,
  )
}

export async function retryOptionScores(owner: string) {
  const data = client.getQueryData(resumeOptionQuery('online', owner).queryKey)

  if (!data) return

  const ids = data.pages.flatMap((page) =>
    page.items
      .filter((item) => item.report === undefined)
      .map((item) => item.resume_id),
  )

  for (let i = 0; i < ids.length; i += 10) {
    const batch = ids.slice(i, i + 10)

    const scores = await client.fetchQuery({
      queryKey: ['ats-score-retry', owner, batch],
      queryFn: () => readMissingOptionScores(owner, batch),
      staleTime: 0,
    })

    patchScores((item) =>
      item.report === undefined && batch.includes(item.resume_id)
        ? { ...item, report: scores.get(item.resume_id) ?? null }
        : item,
    )
  }
}

export function invalidateResumeOptions(id?: string) {
  const source = id && (isOfflineResumeId(id) ? 'offline' : 'online')

  refreshQueries({
    queryKey: source ? ['ats-options', source] : ['ats-options'],
  })
}
