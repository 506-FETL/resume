import { test, expect } from 'vitest'
import { DEFAULT_VERSION_FILTER, isFilterActive } from '../filter'
import {
  applyMetadataDraftPatch,
  createMetadataDraft,
  isMetadataDraftDirty,
  toVersionMutationPayload,
} from '../utils/metadata'
import { normalizeHistoryVersionListItem } from '../utils/versions'

const version = normalizeHistoryVersionListItem({
  id: 2,
  version_no: 2,
  version_name: '投递版',
  description: 'Designer',
  milestone_name: '春招',
  source_type: 'manual',
  tags: ['作品集', 'UI'],
  created_at: '2026-03-01T11:00:00',
  updated_at: '2026-03-01T11:00:00',
  company_id: null,
  submitted_at: null,
  projection_reference_date: '2026-03-01',
})

test('筛选标志只随来源、重点和排序变化，关键词由搜索框单独展示', () => {
  expect(isFilterActive({ ...DEFAULT_VERSION_FILTER, keyword: '作品集' })).toBe(
    false,
  )

  expect(isFilterActive({ ...DEFAULT_VERSION_FILTER, source: 'manual' })).toBe(
    true,
  )

  expect(
    isFilterActive({ ...DEFAULT_VERSION_FILTER, milestoneOnly: true }),
  ).toBe(true)

  expect(isFilterActive({ ...DEFAULT_VERSION_FILTER, sort: 'oldest' })).toBe(
    true,
  )
})

test('编辑元数据先去重和去空格，清空字段时显式提交空值', () => {
  const draft = createMetadataDraft(version)

  const spaced = applyMetadataDraftPatch(draft, {
    versionName: ' 投递版 ',
    tags: ['作品集', ' UI ', 'UI', ''],
  })

  expect(isMetadataDraftDirty(spaced, version)).toBe(false)

  const revised = applyMetadataDraftPatch(spaced, {
    description: ' ',
    milestoneName: '',
    versionName: '终版',
  })

  expect(isMetadataDraftDirty(revised, version)).toBe(true)

  expect(toVersionMutationPayload(revised)).toEqual({
    version_name: '终版',
    description: null,
    milestone_name: null,
    tags: ['作品集', 'UI'],
    company_id: null,
    submitted_at: null,
  })

  expect(draft.description).toBe('Designer')
  expect(isMetadataDraftDirty(createMetadataDraft(), null)).toBe(false)
})
