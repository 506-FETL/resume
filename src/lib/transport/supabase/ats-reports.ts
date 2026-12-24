// 对应 public.ats 的完整报告列。保留旧报告的原始 JSON，由优化模块解释。
// 新增存储列时需明确是否属于报告，避免直接透传到助手和简历联表。
export const atsReportFields =
  'id,created_at,resume_id,user_id,version,meta,readabilityIndex,fixChecklist,summary,scores,findings,todo_items'

const resumeLabel = 'resume_id,display_name,updated_at'
const foreignKey = 'ats_resume_id_fkey'
const reports = `reports:ats!${foreignKey}`

// 左连接保留没有报告的简历，以及关联简历不可读的报告。
export const resumeWithAtsReport = `${resumeLabel},${reports}(${atsReportFields})`

export const atsReportWithResume = `${atsReportFields},resume:resume_config!${foreignKey}(${resumeLabel})`

export const atsScoreReference = `${reports}(id,overall_score:summary->overall_score)`
