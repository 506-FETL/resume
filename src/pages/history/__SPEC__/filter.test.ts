import { test, expect } from 'vitest'
import {
  DEFAULT_VERSION_FILTER,
  isFilterActive,
  matchesVersionFilter,
} from '../filter'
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

test.each(['投递', ' designER ', '春招', '作品', 'ui', ' '])(
  '按名称、描述、里程碑和标签查找版本 %s',
  (keyword) => {
    const filter = { ...DEFAULT_VERSION_FILTER, keyword }

    expect(matchesVersionFilter(version, filter)).toBe(true)
    expect(isFilterActive(filter)).toBe(false)
  },
)

test('来源与里程碑必须同时满足，不把空白名称当作里程碑', () => {
  const filter = { ...DEFAULT_VERSION_FILTER, milestoneOnly: true }

  expect(isFilterActive(filter)).toBe(true)
  expect(matchesVersionFilter(version, filter)).toBe(true)

  expect(
    matchesVersionFilter({ ...version, milestone_name: ' ' }, filter),
  ).toBe(false)

  expect(
    matchesVersionFilter(
      { ...version, description: null, tags: null },
      { ...filter, keyword: 'design' },
    ),
  ).toBe(false)

  expect(matchesVersionFilter(version, { ...filter, source: 'restore' })).toBe(
    false,
  )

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
