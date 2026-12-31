import { SECTION_LABELS } from '../../../resume/contracts/fields.ts'
import type { ScoreKey } from '../../contracts/ats.ts'

export const ATS_SCORE_MAX = {
  job_match: 25,
  content_completeness: 25,
  impact_quantification: 20,
  ats_parsing: 15,
  format_readability: 15,
} satisfies Record<ScoreKey, number>

// 报考院校和专业不参与岗位匹配评分。
const { application_info: _application, ...ATS_SECTION_LABELS } = SECTION_LABELS

export { ATS_SECTION_LABELS }

export const ATS_FIELD_LABELS: Record<string, string> = {
  name: '姓名',
  phone: '手机号',
  email: '邮箱',
  workYears: '工作年限',
  customFields: '自定义信息',
  jobIntent: '意向岗位',
  intentionalCity: '意向城市',
  expectedSalary: '期望薪资',
  dateEntry: '到岗时间',
  schoolName: '学校',
  professional: '专业',
  degree: '学历',
  duration: '时间',
  eduInfo: '教育描述',
  companyName: '公司',
  position: '岗位',
  workDuration: '时间',
  workInfo: '工作描述',
  internshipDuration: '时间',
  internshipInfo: '实习描述',
  experienceName: '经历名称',
  role: '角色',
  campusInfo: '经历描述',
  projectName: '项目名称',
  participantRole: '角色',
  projectDuration: '时间',
  projectInfo: '项目描述',
  description: '说明',
  label: '技能',
  proficiencyLevel: '熟练度',
  certificates: '证书',
  content: '内容',
  hobbies: '兴趣爱好',
}
