import { useMemo } from 'react'
import type { DashboardAction } from './types'
import type { DashboardInsights } from './types'
import type { DashboardResources } from './types'

// 聚合 job / ats 概览，供统计卡与今日待办共用。
export function useDashboardInsights(
  cloudCount: number | undefined,
  resources: DashboardResources,
): DashboardInsights {
  const {
    data: jobs,
    hasLoaded: jobsReady,
    loading: jobsLoading,
  } = resources.jobs

  const { data: ats, hasLoaded: atsReady, loading: atsLoading } = resources.ats

  return useMemo(() => {
    const hasCloudResume = cloudCount !== undefined && cloudCount > 0

    const resumesWithoutAts =
      atsReady && hasCloudResume
        ? Math.max(0, cloudCount - ats.atsResumeCount)
        : 0

    const savedToApply = jobs.stages.saved ?? 0

    const actions: DashboardAction[] = []

    if (ats.atsTodoTotal > 0) {
      actions.push({
        id: 'ats-todo',
        count: ats.atsTodoTotal,
        label: '简历优化建议',
        unit: '项',
        to: '/optimize',
      })
    }
    if (savedToApply > 0) {
      actions.push({
        id: 'to-apply',
        count: savedToApply,
        label: '待投递的收藏岗位',
        unit: '个',
        to: '/tracker',
      })
    }
    if (resumesWithoutAts > 0) {
      actions.push({
        id: 'no-ats',
        count: resumesWithoutAts,
        label: '待检测的简历',
        unit: '份',
        to: '/optimize',
      })
    }

    return {
      funnel: {
        applied: jobs.applied,
        interview: jobs.stages.interview ?? 0,
        offer: jobs.stages.offer ?? 0,
        avgAtsScore: ats.avgAtsScore,
        atsResumeCount: ats.atsResumeCount,
        scoredResumeCount: ats.scoredResumeCount,
      },
      actions,
      loading:
        (!jobsReady && jobsLoading) ||
        (!atsReady && atsLoading) ||
        cloudCount === undefined,
      jobsLoading: !jobsReady && jobsLoading,
      atsLoading: !atsReady && atsLoading,
    }
  }, [jobs, jobsReady, jobsLoading, ats, atsReady, atsLoading, cloudCount])
}
