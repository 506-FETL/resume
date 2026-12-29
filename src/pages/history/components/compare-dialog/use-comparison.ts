import { useVersionSnapshot } from '../../hooks/use-version-snapshot'
import { useEffect, useMemo, useState } from 'react'
import type { ComparisonVersion } from '@/modules/resume/contracts/history-list'
import { readComparisonNeighbor } from '@/modules/resume/adapters/history/queries/comparison'
import useUserStore from '@/modules/identity/store'
import { diffSnapshots, totalChangedFields } from '../../compare'
import useHistoryStore from '../../store'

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
  const versions = useHistoryStore((state) => state.versions)
  const total = useHistoryStore((state) => state.versionTotal)
  const resumeId = useHistoryStore((state) => state.resumeId)
  const owner = useUserStore((state) => state.currentUser?.id)
  const [remote, setRemote] = useState<VersionOption | null>()
  const [error, setError] = useState(false)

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

  useEffect(() => {
    if (!open || known || remote !== undefined || error || !resumeId || !owner)
      return

    let active = true

    const neighbor = (direction: 'earlier' | 'later') =>
      readComparisonNeighbor(owner, resumeId, selected.version_no, direction)

    async function findNeighbor() {
      if (selected.version_no > 1) {
        const earlier = await neighbor('earlier')

        if (earlier.error || earlier.data || !active) return earlier
      }
      if (newer) return { data: newer, error: null }

      return neighbor('later')
    }

    findNeighbor().then(({ data, error }) => {
      if (!active) return
      if (error || !data) setError(true)
      else setRemote(data)
    })

    return () => {
      active = false
    }
  }, [open, known, remote, error, resumeId, owner, selected.version_no, newer])

  return {
    choice: known ?? remote ?? undefined,
    error,
    retry: () => setError(false),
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
  const current = useHistoryStore((s) => s.currentResume?.snapshot)
  const currentError = useHistoryStore((s) => s.currentResumeError)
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
      useHistoryStore.getState().reloadCurrentResume()
  }

  return {
    diffs,
    changed,
    loading: !before || !after,
    failed: Boolean(leftError || rightError),
    retry,
  }
}
