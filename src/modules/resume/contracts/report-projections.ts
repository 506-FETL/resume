export interface ResumeReportLabel {
  resume_id: string
  display_name: string
  updated_at: string
}

export interface ResumeReportScore {
  id: number
  overall_score: number | null
}

export interface ResumeReportOption extends ResumeReportLabel {
  created_at: string
  // undefined 表示检测记录未能读取；null 表示确实没有报告。
  report: ResumeReportScore | null | undefined
}

// 简历只提供联表结果，报告正文由使用方解释。
export type ReadResumeReportSelection = (
  owner: string,
  resumeId: string | null,
) => Promise<{ resume: ResumeReportLabel | null; report: unknown }>
