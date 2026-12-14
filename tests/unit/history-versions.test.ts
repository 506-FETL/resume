import { afterEach, expect, test, vi } from 'vitest'
import {
  areSnapshotsEqual,
  buildResumeSnapshot,
} from '@/lib/supabase/resume/history/build-snapshot'
import { createResumeSnapshotHash } from '@/lib/supabase/resume/history/snapshot'
import type { ResumeHistoryVersionListRow } from '@/lib/supabase/resume/history/types'
import {
  buildCurrentResume,
  getCurrentSyncState,
  getVersionSubtitle,
  getVersionTitle,
  groupVersionsByDay,
  normalizeHistoryVersionListItem,
} from '@/pages/history/utils/versions'

const templateBinding = {
  source: 'official',
  templateId: 'classic',
  templateVersion: 1,
}

afterEach(() => {
  vi.useRealTimers()
})

test('恢复必须能准确定位模板，缺失或损坏的引用不能替换为默认模板', () => {
  expect(() => buildResumeSnapshot({})).toThrow('缺少有效模板引用')

  for (const change of [
    { templateId: ' ' },
    { templateVersion: 0 },
    { source: 'unknown' },
  ]) {
    expect(() =>
      buildResumeSnapshot({
        templateBinding: { ...templateBinding, ...change },
      }),
    ).toThrow('模板引用无效')
  }
})

test('旧版栏目名可以恢复，新旧字段共存时优先现值，修改结果不影响旧快照', () => {
  const original = {
    template_binding: templateBinding,
    font: { fontFamily: 'SimSun', fontSize: 16 },
    workExperience: {
      items: [{ entryId: 'legacy', companyName: '青山', ignored: undefined }],
    },
    jobIntent: { jobIntent: '研究员' },
    job_intent: { jobIntent: '设计师' },
  }

  const snapshot = buildResumeSnapshot(original)

  expect(snapshot.templateBinding).toEqual(templateBinding)

  expect(snapshot.font).toMatchObject({
    fontFamily: 'noto-serif-sc',
    fontSize: 16,
  })

  expect(snapshot.job_intent.jobIntent).toBe('设计师')

  expect(snapshot.work_experience.items).toStrictEqual([
    { entryId: 'legacy', companyName: '青山' },
  ])

  snapshot.work_experience.items[0].companyName = '海风'
  expect(original.workExperience.items[0].companyName).toBe('青山')
})

test('快照比较和摘要忽略对象键顺序，条目换序或内容变化仍能识别', async () => {
  const first = { entryId: 'a', name: '游泳' }
  const second = { entryId: 'b', name: '长跑' }

  const snapshot = buildResumeSnapshot({
    templateBinding,
    hobbies: { hobbies: [first, second] },
  })

  const reordered = buildResumeSnapshot({
    templateBinding,
    hobbies: { hobbies: [{ name: '游泳', entryId: 'a' }, second] },
  })

  const hash = await createResumeSnapshotHash(snapshot)

  expect(areSnapshotsEqual(snapshot, reordered)).toBe(true)
  expect(await createResumeSnapshotHash(reordered)).toBe(hash)
  expect(areSnapshotsEqual(snapshot, null)).toBe(false)

  for (const hobbies of [
    [second, first],
    [first, { ...second, name: '跑步' }],
  ]) {
    const changed = buildResumeSnapshot({
      templateBinding,
      hobbies: { hobbies },
    })

    expect(areSnapshotsEqual(snapshot, changed)).toBe(false)
    expect(await createResumeSnapshotHash(changed)).not.toBe(hash)
  }
})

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
    company_id: null,
    submitted_at: null,
    projection_reference_date: created_at.slice(0, 10),
  }
}

test('历史列表按本地日期分组，跨月仍显示昨天，保留同日顺序及里程碑', () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 2, 1, 12))

  const latest = normalizeHistoryVersionListItem({
    ...version(5, '2026-03-01T11:00:00'),
    tags: [' 投递 ', '', '投递', '定稿'],
    version_name: ' 技术岗 ',
    milestone_name: ' 春招 ',
  })

  const older = version(4, '2026-03-01T00:00:00')

  const groups = groupVersionsByDay([
    latest,
    older,
    version(3, '2026-02-28T23:59:59'),
    version(2, '2026-02-26T10:00:00'),
    version(1, '2025-12-30T10:00:00'),
  ])

  expect(groups.map((group) => group.label)).toEqual([
    '今天',
    '昨天',
    '2 月 26 日',
    '2025 年 12 月 30 日',
  ])

  expect(groups[0].items).toEqual([latest, older])
  expect(latest.tags).toEqual(['投递', '定稿'])
  expect(getVersionTitle(latest)).toBe('技术岗')
  expect(getVersionSubtitle(latest)).toBe('春招')
  expect(getVersionTitle(older)).toBe('版本 V4')
  expect(getVersionSubtitle(older)).toBe('V4')
})
