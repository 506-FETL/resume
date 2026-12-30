import {
  infiniteQueryOptions,
  isCancelledError,
  useInfiniteQuery,
} from '@tanstack/react-query'
import {
  refreshQueries,
  workspaceQueryClient as client,
} from '@/lib/data/query-client'
import { record } from '@/lib/diagnostics'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import useUserStore from '@/modules/identity/store'
import type { StoreApi } from 'zustand'
import type { ResumeReportLabel as AtsResumeLabel } from '@/modules/resume/contracts/report-projections'
import { getErrorMessage } from '@/utils/error'
import {
  readAtsResumePage,
  readSelectedResumeOption,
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

interface ResumeOptionsState {
  selectedResumeId: string | null
  selectedResumeOption: AtsResumeLabel | null
  selectedResumeRevision: number
  optionScoresLoading: boolean
  reconcileOptionReport: (item: AtsResumeOption) => void
}

export function createAtsResumeOptions(
  set: StoreApi<ResumeOptionsState>['setState'],
  get: StoreApi<ResumeOptionsState>['getState'],
) {
  const retryOptionScores = async (owner: string) => {
    const pageQuery = resumeOptionQuery('online', owner)

    const ids = client
      .getQueryData(pageQuery.queryKey)
      ?.pages.flatMap((page) =>
        page.items
          .filter((item) => item.report === undefined)
          .map((item) => item.resume_id),
      )

    if (!ids?.length || get().optionScoresLoading) return

    set({ optionScoresLoading: true })

    try {
      // 仅补读未知状态，单批不超过一页，避免 URL 过长。
      for (let i = 0; i < ids.length; i += 10) {
        const batch = ids.slice(i, i + 10)

        const scores = await client.fetchQuery({
          queryKey: ['ats-options', 'online', owner, 'scores', batch],
          queryFn: () => readMissingOptionScores(owner, batch),
        })

        if (currentOwner() !== owner) return

        patchScores((item) =>
          item.report === undefined && batch.includes(item.resume_id)
            ? { ...item, report: scores.get(item.resume_id) ?? null }
            : item,
        )
      }

      const selected = findResumeOption(get().selectedResumeId ?? '', 'online')

      if (selected) get().reconcileOptionReport(selected)
    } catch (error) {
      if (!isCancelledError(error)) record('request', 'failed')
    } finally {
      if (owner === currentOwner()) set({ optionScoresLoading: false })
    }
  }

  return {
    selectedResumeOption: null as AtsResumeLabel | null,
    selectedResumeRevision: 0,
    optionScoresLoading: false,
    retryOptionScores,
    loadSelectedResumeOption: async (
      id: string,
      source: ResumeSource,
      owner: string | null,
    ) => {
      try {
        const option =
          findResumeOption(id, source) ??
          (await client.fetchQuery({
            queryKey: ['ats-options', source, owner, 'label', id],
            networkMode: source === 'offline' ? 'always' : 'online',
            queryFn: () => readSelectedResumeOption(id, source, owner),
          }))

        if (get().selectedResumeId === id && owner === currentOwner())
          set({ selectedResumeOption: option })
      } catch (error) {
        if (!isCancelledError(error)) record('request', 'failed')
      }
    },
    invalidateResumeOptions: (id?: string, confirmed?: AtsResumeLabel) => {
      const source = id && (isOfflineResumeId(id) ? 'offline' : 'online')

      refreshQueries({
        queryKey: source ? ['ats-options', source] : ['ats-options'],
      })

      if (id && get().selectedResumeId !== id) return
      if (confirmed && confirmed.resume_id === id)
        set({ selectedResumeOption: confirmed })
      else
        set((state) => ({
          selectedResumeRevision: state.selectedResumeRevision + 1,
        }))
    },
    resetResumeOptions: () => {
      client.removeQueries({ queryKey: ['ats-options'] })
      set({ selectedResumeOption: null, optionScoresLoading: false })
    },
  }
}
