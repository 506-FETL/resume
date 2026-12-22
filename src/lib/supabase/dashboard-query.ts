export const dashboardFields =
  'resume_id,created_at,updated_at,type,display_name,parent_resume_id'

export const dashboardPreviewFields =
  `${dashboardFields},template_binding` as const

export const dashboardOrder = 'updated_at.desc,created_at.desc,id.desc'
