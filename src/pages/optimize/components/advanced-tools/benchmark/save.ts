import type { Suggestion } from '@/pages/optimize/types'
import type { ResumeToolContext } from '@/modules/optimization/ui/tools/types'
import type { Experience } from './experience'
import { normalizeResumeFormData } from '@/modules/resume/contracts/snapshot'
import get from 'lodash/get'
import { setLeaf } from '@/modules/resume/adapters/automerge/document/set-leaf'
import {
  isNonEmptyPlainText,
  valueContainsUserInputPlaceholder,
} from '@/modules/optimization/domain/ats/result/suggestion-readiness'
import { resumeHtmlToText } from '@/modules/import/adapters/text'
import useAtsStore from '@/pages/optimize/store'

export function validDraft(html: string) {
  const text = resumeHtmlToText(html)

  return isNonEmptyPlainText(text) && !valueContainsUserInputPlaceholder(text)
}

export async function saveExperience(
  source: Experience,
  before: string,
  after: string,
  context: ResumeToolContext,
) {
  if (!validDraft(after) || before === after) throw new Error('请先完成修改')

  const isCurrent = useAtsStore.getState().isReportAccountCurrent()
  const { resumeId, resumeType } = context
  const { path, entryId } = source

  const change: Suggestion & { expectedEntryId: string } = {
    before,
    after,
    fixed: false,
    reason: '手动修改经历',
    kind: 'replace_text',
    valueType: 'html_string',
    expectedEntryId: entryId,
    locate: {
      path,
      sectionLabel: source.label,
      itemLabel: null,
      fieldLabel: '经历描述',
    },
  }

  let resume = context.resume

  if (resumeType === 'online') {
    const { syncAutomergeDocument } =
      await import('@/modules/resume/adapters/automerge/document/sync')

    if (!isCurrent()) return false

    const patch = await syncAutomergeDocument(resumeId, [change])

    resume = { ...resume, ...patch }
  } else {
    const { updateOfflineResume } =
      await import('@/modules/resume/adapters/indexeddb')

    if (!isCurrent()) return false

    await updateOfflineResume(resumeId, (latest) => {
      const current = normalizeResumeFormData(latest)
      const entry = get(current, path.slice(0, path.lastIndexOf('.')))
      const value = get(current, path)

      if (
        !isCurrent() ||
        entry?.entryId !== entryId ||
        entry.hidden ||
        (value !== before && value !== after)
      )
        throw new Error('经历已变化，请刷新后再试')

      setLeaf(current, path.split('.'), after)
      resume = current

      return { [source.section]: current[source.section] }
    })
  }

  const state = useAtsStore.getState()
  const active = state.advancedToolResumeContext

  if (
    !isCurrent() ||
    active?.resumeId !== resumeId ||
    active.resumeType !== resumeType
  )
    return false

  state.setAdvancedToolResumeContext({ ...active, resume })

  return true
}
