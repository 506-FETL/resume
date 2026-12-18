import {
  bindJobResume,
  jobContextUrl,
  useJobContextStore,
} from '@/lib/job-context'
import {
  collectSectionEvidence,
  recordPreparationEvidence,
} from '@/lib/resume-preparation/evidence'
import { DEFAULT_ORDER } from '@/lib/schema'
import { getDefaultTemplateSelection } from '@/lib/resume-template/runtime/default-selection'
import { resumeTemplateSource } from '@/lib/resume-template/source'
import useResumeListStore from '@/store/resume-library'
import { useResumeCreationStore } from '@/store/resume-creation'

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
