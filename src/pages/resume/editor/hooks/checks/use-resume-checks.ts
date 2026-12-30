import type { PreparationRecord } from '@/modules/optimization/domain/preparation/types'
import { useEffect, useMemo } from 'react'
import isEqual from 'es-toolkit/compat/isEqual'
import { useDebouncedValue } from '@/hooks/timing/use-debounce'
import { checkResume } from '@/modules/optimization/application/content-check'
import { derivedEvidence } from '@/modules/optimization/adapters/evidence-service'
import {
  useDerivedMetadata,
  usePreparationRecord,
} from '@/modules/optimization/flows/preparation/hooks'
import { useEditorSnapshot } from '../document/use-editor-snapshot'
import useResumeStore from '@/modules/resume/store/form'
import useUserStore from '@/modules/identity/store'
import { cancelProofreading } from '../../utils/check-actions'
import { useResumeCheckStore } from '../../store/checks'
import { useResumeReviewStore } from '../../review-store'

const emptyRecord: PreparationRecord = { evidence: [], resolutions: {} }
const INPUT_CHECK_DELAY = 250

/** 编辑器只挂载一次；侧栏与导出共享检查结果和请求状态。 */
export function useResumeChecks() {
  const initialized = useResumeStore((state) => state.isInitialized)

  const ownerId = useUserStore((state) => state.currentUser?.id ?? null)
  const resumeId = useResumeStore((state) => state.currentResumeId)
  const identity = `${ownerId ?? 'guest'}:${resumeId}`
  const preparation = usePreparationRecord(resumeId, initialized)
  const derived = useDerivedMetadata(resumeId, initialized)
  const revision = useResumeCheckStore((state) => state.revision)
  const proofreadIssues = useResumeCheckStore((state) => state.proofreadIssues)
  const layoutIssues = useResumeCheckStore((state) => state.layoutIssues)

  const layoutSignature = useResumeCheckStore(
    (state) => state.layoutSnapshotSignature,
  )

  const review = useResumeReviewStore((state) => state.active)

  const snapshot = useEditorSnapshot(initialized)

  const settled = useDebouncedValue(snapshot, INPUT_CHECK_DELAY)

  const snapshotSignature = useMemo(
    () => (settled ? JSON.stringify(settled) : ''),
    [settled],
  )

  useEffect(() => {
    const state = useResumeCheckStore.getState()

    if (
      state.identity !== identity ||
      !state.proofreadSignature ||
      state.proofreadStatus === 'stale' ||
      state.proofreadStatus === 'idle' ||
      state.proofreadSignature ===
        (snapshot === settled ? snapshotSignature : JSON.stringify(snapshot))
    )
      return

    if (state.proofreadStatus === 'running') cancelProofreading('stale')
    else useResumeCheckStore.setState({ proofreadStatus: 'stale' })
  }, [identity, snapshot, settled, snapshotSignature])

  useEffect(() => {
    if (review) cancelProofreading()
  }, [review])

  useEffect(() => {
    if (!resumeId) return

    cancelProofreading()
    useResumeCheckStore.getState().reset(identity, resumeId, ownerId)

    return () => {
      cancelProofreading()
    }
  }, [identity, ownerId, resumeId])

  useEffect(() => {
    if (!revision) return

    preparation.retry()
    derived.retry()
    // 只有用户主动重新检查时重读来源，不能随 hook 返回函数的身份变化重复请求。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision])

  const checked = useMemo(() => {
    if (!resumeId || !initialized || !snapshot || snapshot !== settled)
      return null

    const base = preparation.record ?? emptyRecord

    try {
      const record = {
        ...base,
        evidence: [
          ...new Map(
            [
              ...derivedEvidence(derived.metadata, snapshot),
              ...base.evidence,
            ].map((item) => [item.id, item]),
          ).values(),
        ],
      }

      return { record, result: checkResume(snapshot, record) }
    } catch (error) {
      return {
        error: error instanceof Error ? error.message : '检查未完成，请重试',
      }
    }
    // 主动重试需重新执行本地规则，排版和校对变化只合并结果。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    resumeId,
    initialized,
    snapshot,
    settled,
    preparation.record,
    derived.metadata,
    revision,
  ])

  useEffect(() => {
    const state = useResumeCheckStore.getState()

    if (!checked || state.identity !== identity) return

    const sourceError = preparation.error ?? derived.error

    const sourceStatus = sourceError
      ? 'error'
      : preparation.loading || derived.loading
        ? 'loading'
        : 'ready'

    if (!checked.result) {
      useResumeCheckStore.setState({
        snapshotSignature,
        issues: [],
        aiEvidence: [],
        ruleStatus: 'error',
        ruleError: checked.error,
        sourceStatus,
        sourceError,
      })

      return
    }

    const { result, record } = checked

    const outdated =
      !!state.proofreadSignature &&
      state.proofreadSignature !== snapshotSignature

    const aiIssues = outdated
      ? []
      : proofreadIssues.map((issue) => ({
          ...issue,
          resolved: record.resolutions[issue.id]?.signature === issue.signature,
        }))

    const ruleTargets = new Set(
      result.issues.flatMap((issue) =>
        issue.targets.map((target) =>
          JSON.stringify([target.section, target.path, target.quote]),
        ),
      ),
    )

    const distinctAiIssues = aiIssues.filter(
      (issue) =>
        !issue.targets.every((target) =>
          ruleTargets.has(
            JSON.stringify([target.section, target.path, target.quote]),
          ),
        ),
    )

    const issues = [
      ...result.issues,
      ...distinctAiIssues,
      ...(layoutSignature === snapshotSignature ? layoutIssues : []).map(
        (issue) => ({
          ...issue,
          resolved: record.resolutions[issue.id]?.signature === issue.signature,
        }),
      ),
    ]

    useResumeCheckStore.setState({
      snapshotSignature,
      issues: isEqual(issues, state.issues) ? state.issues : issues,
      aiEvidence: result.aiEvidence,
      record,
      sourceStatus,
      sourceError,
      ruleStatus: 'ready',
      ruleError: null,
    })
  }, [
    identity,
    snapshotSignature,
    checked,
    preparation.loading,
    preparation.error,
    derived.loading,
    derived.error,
    proofreadIssues,
    layoutIssues,
    layoutSignature,
  ])
}
