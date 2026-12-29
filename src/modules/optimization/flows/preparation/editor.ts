import { collectSectionEvidence } from '@/modules/optimization/adapters/evidence-service'
import { updatePreparation } from '@/modules/optimization/adapters/preparation/storage'
import { createResumeEntryId } from '@/modules/resume/adapters/automerge/initialization'
import { textToResumeHtml } from '@/modules/import/domain/text'
import { PROFILE_GUIDES } from '@/modules/optimization/domain/preparation/const'
import type { ResumeProfile } from '@/modules/resume/creation/contracts/drafts'
import type { WorkExperienceItem } from '@/modules/resume/contracts/schema/form/experience/workExperience'
import type { ProjectExperienceItem } from '@/modules/resume/contracts/schema/form/experience/projectExperience'
import useResumeStore from '@/modules/resume/store/form'
import useUserStore from '@/modules/identity/store'

type PreparationExample =
  | { section: 'work_experience'; item: WorkExperienceItem }
  | { section: 'project_experience'; item: ProjectExperienceItem }

function buildExample(profile: ResumeProfile): PreparationExample {
  const { section, example } = PROFILE_GUIDES[profile]
  const entryId = createResumeEntryId()
  const html = textToResumeHtml(example)

  if (section === 'work_experience')
    return {
      section,
      item: {
        entryId,
        hidden: false,
        companyName: '',
        position: '',
        workDuration: ['', ''],
        workInfo: html,
      },
    }

  if (section !== 'project_experience')
    throw new Error('该栏目暂不支持添加示例')

  return {
    section,
    item: {
      entryId,
      hidden: false,
      projectName: '',
      participantRole: '',
      projectDuration: ['', ''],
      projectInfo: html,
    },
  }
}

export async function addPreparationExample({
  resumeId,
  ownerId,
  profile,
  isReviewing,
}: {
  resumeId: string
  ownerId: string | null
  profile: ResumeProfile
  isReviewing: () => boolean
}) {
  const { accountRevision } = useUserStore.getState()
  const { docHandle } = useResumeStore.getState()

  const canWrite = () => {
    const user = useUserStore.getState()
    const editor = useResumeStore.getState()

    return (
      (user.currentUser?.id ?? null) === ownerId &&
      user.accountRevision === accountRevision &&
      editor.isInitialized &&
      editor.currentResumeId === resumeId &&
      editor.docHandle === docHandle &&
      !isReviewing()
    )
  }

  if (!canWrite()) return

  const { section, item } = buildExample(profile)
  const evidence = collectSectionEvidence(section, { items: [item] }, 'example')

  // 先落实来源，等待期间若切换文档或账号，只留下已保存的来源。
  await updatePreparation(resumeId, ownerId, (record) => ({
    ...record,
    profile,
    evidence: [...record.evidence, ...evidence],
  }))

  if (!canWrite()) return

  const state = useResumeStore.getState()

  if (section === 'work_experience') {
    state.updateForm(section, { items: [...state.work_experience.items, item] })
  } else {
    state.updateForm(section, {
      items: [...state.project_experience.items, item],
    })
  }

  return { resumeId, section }
}

export function clearImportedSource(resumeId: string, ownerId: string | null) {
  return updatePreparation(resumeId, ownerId, (record) => ({
    ...record,
    sourceText: undefined,
    sourceName: undefined,
    unassignedText: undefined,
  }))
}
