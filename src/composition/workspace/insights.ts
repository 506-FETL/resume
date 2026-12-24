import {
  readWorkspaceRound,
  workspacePeriod,
} from '@/modules/workspace/application/insights'
import { workspaceInsights } from '@/modules/workspace/adapters/insights'
import { followUpPeriod } from '@/modules/tracker/contracts/follow-up'
import {
  PERSISTED_VALUE_TYPES,
  SUGGESTION_KINDS,
} from '@/modules/optimization/contracts/suggestion-values'

const atsRules = {
  suggestionKinds: SUGGESTION_KINDS,
  valueTypes: PERSISTED_VALUE_TYPES,
}

export function workspaceQueries(owner: string) {
  // 创建读取周期时固定本地日期。重试单项时与其余卡片仍采用同一个统计周期。
  const now = new Date()
  const period = workspacePeriod(now, followUpPeriod(now))

  return readWorkspaceRound((sections) =>
    workspaceInsights(owner, period, atsRules, sections),
  )
}
