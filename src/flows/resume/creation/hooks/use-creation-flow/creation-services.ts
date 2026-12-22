import { bindJobResume } from '@/flows/tracker/job-context'
import { jobContextUrl } from '@/routes/tracker/job-context-url'
import { useJobContextStore } from '@/store/tracker/job-context'
import {
  collectSectionEvidence,
  recordPreparationEvidence,
} from '@/modules/optimization/adapters/preparation/evidence'
import { DEFAULT_ORDER } from '@/modules/resume/contracts/snapshot'
import { getDefaultTemplateSelection } from '@/modules/template/adapters/source/default-selection'
import { resumeTemplateSource } from '@/modules/template/adapters/source'
import useResumeListStore from '@/store/resume-library'
import { useResumeCreationStore } from '@/flows/resume/creation/creation-store'

async function recordExample(resumeId: string, owner: string | null) {
  const prepared = useResumeCreationStore.getState().prepared

  if (prepared?.resumeId !== resumeId) return

  await recordPreparationEvidence(
    resumeId,
    owner,
    DEFAULT_ORDER.flatMap((section) =>
      collectSectionEvidence(section, prepared.snapshot[section], 'example'),
    ),
    '简历已创建，示例检查记录保存失败，请在导出前重试',
  )
}

export const creationServices = {
  bindJobResume,
  jobContextUrl,
  useJobContextStore,
  recordExample,
  getDefaultTemplateSelection,
  resumeTemplateSource,
  useResumeListStore,
  useResumeCreationStore,
}
