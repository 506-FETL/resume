import type {
  FindingsGroup,
  Locate,
} from '@/modules/optimization/contracts/ats'
import { SEVERITY_ORDER } from '../formatter/const'

export function pendingCount(findings: FindingsGroup) {
  return SEVERITY_ORDER.flatMap((severity) => findings[severity]).reduce(
    (count, finding) =>
      count +
      finding.fix.suggestions.filter((item) => !item.fixed && item.locate.path)
        .length,
    0,
  )
}

export function fieldName(locate: Locate) {
  return (
    [locate.sectionLabel, locate.itemLabel, locate.fieldLabel]
      .filter(Boolean)
      .join(' / ') || locate.path
  )
}
