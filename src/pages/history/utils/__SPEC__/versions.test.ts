import { expect, test } from 'vitest'
import type { ResumeHistoryVersionListRow } from '@/modules/resume/contracts/history'
import {
  buildCurrentResume,
  getCurrentSyncState,
  getVersionTitle,
  normalizeHistoryVersionListItem,
} from '../versions'

const templateBinding = {
  source: 'official',
  templateId: 'classic',
  templateVersion: 1,
}

test('只有最新版本的正文摘要存在且与当前内容一致时才显示已同步', async () => {
  const current = await buildCurrentResume({
    resume_id: 'r',
    updated_at: null,
    display_name: ' ',
    description: ' 申请材料 ',
    type: null,
    basics: { name: '林晓' },
    job_intent: null,
    application_info: null,
    edu_background: null,
    work_experience: null,
    internship_experience: null,
    campus_experience: null,
    project_experience: null,
    skill_specialty: null,
    honors_certificates: null,
    self_evaluation: null,
    hobbies: null,
    order: null,
    visibility: null,
    spacing: null,
    font: null,
    theme: null,
    template_binding: templateBinding,
  })

  const latest = { id: 1, version_no: 5, content_hash: current.contentHash }

  expect(current).toMatchObject({
    displayName: '未命名简历',
    description: '申请材料',
  })

  expect(getCurrentSyncState(current, latest)).toEqual({
    latestVersionNo: 5,
    synced: true,
  })

  expect(getCurrentSyncState(current, null)).toEqual({
    latestVersionNo: null,
    synced: false,
  })

  for (const content_hash of [null, '', 'older']) {
    expect(getCurrentSyncState(current, { ...latest, content_hash })).toEqual({
      latestVersionNo: 5,
      synced: false,
    })
  }
})

function version(
  number: number,
  created_at: string,
): ResumeHistoryVersionListRow {
  return {
    id: number,
    version_no: number,
    version_name: null,
    description: null,
    milestone_name: null,
    source_type: 'manual',
    tags: null,
    created_at,
    updated_at: created_at,
    company_id: null,
    submitted_at: null,
    projection_reference_date: created_at.slice(0, 10),
  }
}

test('历史版本标题和里程碑去除首尾空格，空白名称回退到版本号', () => {
  const latest = normalizeHistoryVersionListItem({
    ...version(5, '2026-03-01T11:00:00'),
    tags: [' 投递 ', '', '投递', '定稿'],
    version_name: ' 技术岗 ',
    milestone_name: ' 春招 ',
  })

  const older = version(4, '2026-03-01T00:00:00')

  expect(latest.tags).toEqual(['投递', '定稿'])
  expect(getVersionTitle(latest)).toBe('技术岗')
  expect(latest.milestone_name).toBe('春招')
  expect(getVersionTitle(older)).toBe('版本 V4')

  expect(
    normalizeHistoryVersionListItem({ ...older, milestone_name: '  ' })
      .milestone_name,
  ).toBeNull()
})
