import { mergeField } from './field-merge'
import isEqual from 'es-toolkit/compat/isEqual'
import type { PersistedResumeSnapshot } from '../contracts/schema/persisted'

type Section = keyof PersistedResumeSnapshot

const labels: Record<Section, string> = {
  basics: '基本信息',
  job_intent: '求职意向',
  application_info: '报考信息',
  edu_background: '教育背景',
  work_experience: '工作经历',
  internship_experience: '实习经验',
  campus_experience: '校园经历',
  project_experience: '项目经验',
  skill_specialty: '技能特长',
  honors_certificates: '荣誉证书',
  self_evaluation: '自我评价',
  hobbies: '兴趣爱好',
  order: '栏目顺序',
  visibility: '栏目显示设置',
  type: '简历类型',
  templateBinding: '简历模板',
  spacing: '间距',
  font: '字体',
  theme: '主题',
}

export interface OfflineDocumentWrite {
  base: PersistedResumeSnapshot
  snapshot: PersistedResumeSnapshot
}

export class OfflineDocumentConflict extends Error {
  readonly recover: () => OfflineDocumentWrite

  constructor(section: Section, write: OfflineDocumentWrite) {
    super(
      `另一窗口也修改了「${labels[section]}」。请先复制本页修改，再刷新核对。`,
    )

    this.name = 'OfflineDocumentConflict'
    this.recover = () => structuredClone(write)
  }
}

export function mergeOfflineDocument(
  write: OfflineDocumentWrite,
  current: PersistedResumeSnapshot,
) {
  const { base, snapshot } = write
  const changes: Partial<PersistedResumeSnapshot> = {}

  for (const section of Object.keys(current) as Section[]) {
    if (
      !base ||
      !snapshot ||
      !Object.hasOwn(base, section) ||
      !Object.hasOwn(snapshot, section)
    )
      throw new Error(
        '缺少简历编辑前后的完整内容，请先复制修改，再重新打开简历。',
      )

    const value = mergeField(
      section,
      base[section],
      snapshot[section],
      current[section],
      () => {
        throw new OfflineDocumentConflict(section, write)
      },
    )

    if (!isEqual(value, current[section]))
      Object.assign(changes, { [section]: value })
  }

  return { changes, merged: { ...current, ...changes } }
}
