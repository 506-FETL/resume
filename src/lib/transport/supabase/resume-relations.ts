// 两个既有 PostgREST 外键的只读投影。保留单次请求和左连接，
// 无权读取的关联行必须表现为 null，不能借关联查询取得简历正文。
export const jobResumeReference =
  'resume:resume_config!company_resume_id_fkey(type,display_name)'

export const jobResumeOwner = 'resume.user_id'

export const publishedVersionReference =
  'version:resume_config_versions!resume_shares_version_id_fkey(id,document_revision,status)'
