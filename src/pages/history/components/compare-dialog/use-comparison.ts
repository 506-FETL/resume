import { useVersionSnapshot } from '../../hooks/use-version-snapshot'
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import type { ComparisonVersion } from '@/modules/resume/contracts/history-list'
import { readComparisonNeighbor } from '@/modules/resume/adapters/history/queries/comparison'
import useUserStore from '@/modules/identity/store'
import { diffSnapshots, totalChangedFields } from '../../compare'
import useHistory from '../../store'

export type VersionOption = ComparisonVersion

export type ComparisonChoice = VersionOption | 'current'

export function useDefaultBase(
  open: boolean,
  selected: VersionOption,
): {
  choice?: ComparisonChoice
  error: boolean
  retry: () => void
} {
  const { versions, versionTotal: total, resumeId } = useHistory()
  const owner = useUserStore((state) => state.currentUser?.id)

  const previous = versions.find(
    (row) => row.version_no === selected.version_no - 1,
  )

  const complete = versions.length === total

  // 从最早的存档发起版本间对比时，找离它最近的后一版。
  const newer = versions.reduce<VersionOption | undefined>(
    (best, row) =>
      row.version_no > selected.version_no &&
      (!best || row.version_no < best.version_no)
        ? row
        : best,
    undefined,
  )

  const nearest = complete
    ? versions.reduce<VersionOption | undefined>(
        (best, row) =>
          row.version_no < selected.version_no &&
          (!best || row.version_no > best.version_no)
            ? row
            : best,
        undefined,
      )
    : undefined

  const known =
    previous ??
    nearest ??
    (complete || selected.version_no === 1 ? newer : undefined)

  const remote = useQuery(
    {
      queryKey: ['history', 'neighbor', owner, resumeId, selected.id],
      enabled: open && !known && !!owner && !!resumeId,
      queryFn: async () => {
        if (!owner) throw new Error('请先登录')

        const read = async (direction: 'earlier' | 'later') => {
          const { data, error } = await readComparisonNeighbor(
            owner,
            resumeId,
            selected.version_no,
            direction,
          )

          if (error) throw error

          return data
        }

        const earlier = selected.version_no > 1 ? await read('earlier') : null
        const result = earlier ?? newer ?? (await read('later'))

        if (!result) throw new Error('找不到可比较的版本')

        return result
      },
    },
    client,
  )

  return {
    choice: known ?? remote.data,
    error: !known && remote.isError,
    retry: () => remote.refetch(),
  }
}

export function useComparison(
  open: boolean,
  base: ComparisonChoice | undefined,
  target: ComparisonChoice,
) {
  const leftId = typeof base === 'object' ? base.id : null
  const rightId = typeof target === 'object' ? target.id : null

  const left = useVersionSnapshot(leftId, open)
  const right = useVersionSnapshot(rightId, open)
  const { currentResume, reloadCurrentResume } = useHistory()
  const current = currentResume?.snapshot
  const currentError = useHistory().currentResumeError
  const before = base === 'current' ? current : left.snapshot
  const after = target === 'current' ? current : right.snapshot
  const leftError = base === 'current' ? currentError : left.error
  const rightError = target === 'current' ? currentError : right.error

  const diffs = useMemo(
    () =>
      before && after && before !== after ? diffSnapshots(before, after) : [],
    [before, after],
  )

  const changed = useMemo(() => totalChangedFields(diffs), [diffs])

  function retry() {
    if (leftId !== null && leftError) left.retry()
    if (rightId !== null && rightError) right.retry()
    if (
      (base === 'current' && leftError) ||
      (target === 'current' && rightError)
    )
      reloadCurrentResume()
  }

  return {
    diffs,
    changed,
    loading: !before || !after,
    failed: Boolean(leftError || rightError),
    retry,
  }
}
