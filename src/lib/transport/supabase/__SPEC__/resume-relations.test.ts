import { expect, test } from 'vitest'
import {
  jobResumeOwner,
  jobResumeReference,
  publishedVersionReference,
} from '../resume-relations'

test('岗位与发布记录只读取已公开的关联字段，保留空关联与归属过滤', () => {
  expect(jobResumeReference).toBe(
    'resume:resume_config!company_resume_id_fkey(type,display_name)',
  )

  expect(jobResumeOwner).toBe('resume.user_id')

  expect(publishedVersionReference).toBe(
    'version:resume_config_versions!resume_shares_version_id_fkey(id,document_revision,status)',
  )
})
