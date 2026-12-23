import { expect, it, vi } from 'vitest'
import {
  getFontFamilyCSS,
  getFontFamilyName,
  getResumeFontWeights,
  normalizeResumeFontFamily,
  RESUME_FONT_FAMILIES as families,
} from '../config/font'
import { getVariantFieldMapping } from '../variant/fields'
import { inspectResumePhoto } from '../form/identity/photo'
import { normalizeResumeType } from '../resume-type'
import { migrateVisibility } from '../legacy-fields'
import { DEFAULT_VISIBILITY } from '../visibility'
import {
  applyResumeEntryIdPatches,
  ensureResumeEntryIds,
  hasCompleteResumeEntryIds,
} from '../entry-id'
import { normalizeResumeFormData } from '../normalize'

it('兼容旧版字体与缺省值，中文装饰字体只使用已提供的常规字重', () => {
  expect(normalizeResumeFontFamily(null)).toBe(families.sans)

  expect(getFontFamilyName(normalizeResumeFontFamily('KaiTi'))).toBe(
    'LXGW WenKai',
  )

  expect(getFontFamilyName(families.ibmPlexSans)).toBe('IBM Plex Sans SC')

  expect(getFontFamilyCSS(families.arimo)).toBe(
    "'Arimo Variable', 'Noto Sans SC Variable', sans-serif",
  )

  expect(getFontFamilyCSS(families.zcoolXiaowei)).toBe(
    "'ZCOOL XiaoWei', 'Noto Serif SC Variable', serif",
  )

  expect(getResumeFontWeights(families.zcoolXiaowei)).toEqual({
    normal: 400,
    medium: 400,
    bold: 400,
  })
})

it('兼容缺少显隐数据的旧简历，拒绝未支持的改写板块和失效头像', () => {
  expect(migrateVisibility(null)).toEqual(DEFAULT_VISIBILITY)
  expect(normalizeResumeType('basic')).toBe('default')
  expect(getVariantFieldMapping('basics', 'content')).toBeUndefined()
  expect(inspectResumePhoto('data:image/png;base64,AAAA')).toBeNull()

  const spy = vi.spyOn(globalThis, 'atob').mockImplementationOnce(() => {
    throw new Error('解码失败')
  })

  try {
    expect(inspectResumePhoto('data:image/jpeg;base64,AAAA')).toBeNull()
  } finally {
    spy.mockRestore()
  }
})

it('旧条目中存在损坏值时不误报已补齐，合法条目仍可获得身份', () => {
  const data = normalizeResumeFormData({})

  Reflect.set(data.work_experience, 'items', [null, { position: '工程师' }])
  ensureResumeEntryIds(data)
  expect(hasCompleteResumeEntryIds(data)).toBe(false)
  expect(data.work_experience.items[1].entryId).toBeTruthy()
  expect(hasCompleteResumeEntryIds(undefined)).toBe(true)
  expect(() => applyResumeEntryIdPatches(null, [])).not.toThrow()
})
