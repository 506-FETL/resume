import { expect, test } from 'vitest'
import {
  createBlankResume,
  parseResumeText,
} from '@/modules/import/domain/parse'
import {
  applyResumeEntryIdPatches,
  cloneResumeWithFreshEntryIds,
  collectMissingResumeEntryIdPatches,
  ensureResumeSectionEntryIds,
} from '../entry-id'
import { normalizeResumeFormData } from '../normalize'

function legacyResume() {
  const resume = createBlankResume()

  resume.hobbies.hobbies = [
    { entryId: 'keep', name: '跑步', hidden: false },
    { entryId: 'keep', name: '跑步', hidden: true },
    { entryId: ' ', name: '游泳', hidden: false },
    { entryId: 'x'.repeat(129), name: '骑行', hidden: false },
  ]

  return resume
}

test('旧条目的重复、空白或超长身份可稳定修复，重读不再产生补丁', () => {
  const source = legacyResume()
  const normalized = normalizeResumeFormData(source)

  expect(normalized.hobbies.hobbies[0].entryId).toBe('keep')

  expect(
    ensureResumeSectionEntryIds('hobbies', legacyResume().hobbies),
  ).toEqual(normalized.hobbies)

  const patches = collectMissingResumeEntryIdPatches(source, normalized)

  expect(patches.map((patch) => patch.index)).toEqual([1, 2, 3])
  applyResumeEntryIdPatches(source, patches)
  expect(source).toEqual(normalized)
  expect(collectMissingResumeEntryIdPatches(source, normalized)).toEqual([])
})

test('旧条目编号先去除两端空白，保留长度上限内的原编号', () => {
  const { hobbies } = legacyResume()
  const id = 'a'.repeat(128)

  hobbies.hobbies[0].entryId = ' ' + id + ' '

  expect(
    ensureResumeSectionEntryIds('hobbies', hobbies).hobbies[0].entryId,
  ).toBe(id)
})

test('补写旧身份仅触及仍存在的条目，不覆盖期间修改的正文或复活已删除条目', () => {
  const source = legacyResume()

  const patches = collectMissingResumeEntryIdPatches(
    source,
    normalizeResumeFormData(source),
  )

  const target = {
    hobbies: {
      hobbies: [{ entryId: 'keep', name: '跑步' }, { name: '长跑' }, null],
    },
  }

  applyResumeEntryIdPatches(target, patches)

  expect(target.hobbies.hobbies).toEqual([
    { entryId: 'keep', name: '跑步' },
    { name: '长跑', entryId: patches[0].entryId },
    null,
  ])

  for (const missing of [{}, { hobbies: { hobbies: null } }]) {
    const original = structuredClone(missing)

    applyResumeEntryIdPatches(missing, patches)
    expect(missing).toEqual(original)
  }
})

test('已有身份与待生成的旧身份相同，保留先出现的身份并稳定消除冲突', () => {
  const source = legacyResume()

  const reserved =
    normalizeResumeFormData(legacyResume()).hobbies.hobbies[2].entryId

  source.hobbies.hobbies[0].entryId = reserved

  const result = normalizeResumeFormData(source)

  expect(result.hobbies.hobbies[0].entryId).toBe(reserved)
  expect(result.hobbies.hobbies[2].entryId).toBeTruthy()
  expect(result.hobbies.hobbies[2].entryId).not.toBe(reserved)
})

test('创建独立副本时跨栏目换新身份，同一次创建重试可复现且不影响原件', () => {
  const { content } = parseResumeText('工作经历\n海风公司 | 工程师\n维护搜索')

  content.hobbies.hobbies = [{ entryId: 'hobby', name: '游泳', hidden: true }]

  const original = structuredClone(content)

  function copy() {
    let sequence = 0

    return cloneResumeWithFreshEntryIds(content, () => `new-${++sequence}`)
  }

  const clone = copy()

  expect(clone.work_experience.items).toMatchObject([{ entryId: 'new-1' }])

  expect(clone.hobbies.hobbies).toEqual([
    { entryId: 'new-2', name: '游泳', hidden: true },
  ])

  expect(copy()).toEqual(clone)
  clone.work_experience.items[0].companyName = '修改副本'
  expect(content).toEqual(original)
})
