import {
  normalizeResumeFormData,
  normalizeResumeSection,
} from '@/modules/resume/contracts/schema/normalize'
import { collectMissingResumeEntryIdPatches } from '@/modules/resume/contracts/schema/entry-id'
import { expect, it } from 'vitest'
import { next as Automerge } from '@automerge/automerge'
import { planRemoteFormSync } from '@/modules/resume/application/document/form-remote-sync'
import { classifyLeaf } from '@/modules/resume/application/document/classify-leaf'
import { buildWriteOps } from '@/modules/resume/application/document/write-plan'
import { applyWriteOpsDefault } from '../apply-write-ops'
import { mapCaretByDiff } from '@/modules/collaboration/flows/hooks/collab/text-caret-diff'

it('两份脱机副本并发修改姓名的首尾，合并及重新打开后保留两边输入', () => {
  const basics = { name: '知秋' }
  const original = Automerge.from({ basics })

  function edit(name: string) {
    const plan = planRemoteFormSync(basics, { name })
    const ops = buildWriteOps(plan, 'basics', classifyLeaf)

    expect(ops[0].kind).toBe('updateText')

    return Automerge.change(Automerge.clone(original), (doc) =>
      applyWriteOpsDefault(doc, ops),
    )
  }

  const a = edit('林知秋'),
    b = edit('知秋明')

  const merged = Automerge.merge(a, b)

  expect(merged.basics.name).toBe('林知秋明')
  expect(Automerge.load(Automerge.save(merged))).toEqual(merged)

  expect(Automerge.getHeads(Automerge.merge(b, merged)).sort()).toEqual(
    Automerge.getHeads(merged).sort(),
  )
})

it('工作经历中的富文本整体替换，数组追加和移除后存量字段保持', () => {
  const original = { items: [{ companyName: '青山', workInfo: '<p>原文</p>' }] }

  const next = {
    items: [
      { companyName: '青山', workInfo: '<p>改后</p>' },
      { companyName: '白云', workInfo: '' },
    ],
  }

  const plan = planRemoteFormSync(original, next, ['items'])
  const ops = buildWriteOps(plan, 'work_experience', classifyLeaf)

  expect(ops.map((o) => o.kind)).toEqual(['setLeaf', 'arrayPush'])

  const doc = Automerge.change(
    Automerge.from({ work_experience: original }),
    (d) => applyWriteOpsDefault(d, ops),
  )

  expect(doc.work_experience).toEqual(next)

  const remove = buildWriteOps(
    planRemoteFormSync(next, original, ['items']),
    'work_experience',
    classifyLeaf,
  )

  expect(
    Automerge.change(doc, (d) => applyWriteOpsDefault(d, remove))
      .work_experience,
  ).toEqual(original)
})

it.each([
  ['经历', '项目经历', 1, 3],
  ['项目经历', '项目', 3, 2],
  ['姓名', '姓名', -1, 0],
  ['原文字段', '原文修改后', 1, 1],
  ['简历', '', 2, 0],
])('协作者把 %s 改成 %s 时光标跟随原文', (before, after, caret, expected) => {
  expect(mapCaretByDiff(before, after, caret)).toBe(expected)
})

it('并发重排和编辑保留原经历，删除首项不传播显隐，重开后还能编辑', () => {
  const a = { entryId: 'a', companyName: '甲', position: '开发', hidden: true }
  const b = { entryId: 'b', companyName: '乙', position: '开发' }
  const key = 'work_experience'
  const original = Automerge.from({ work_experience: { items: [a, b] } })
  const read = (doc: typeof original) => normalizeResumeSection(key, doc[key])

  function edit(
    doc: typeof original,
    items: (typeof b & { hidden?: boolean })[],
  ) {
    const plan = planRemoteFormSync(read(doc), { items }, ['items'], [], key)
    const ops = buildWriteOps(plan, key, classifyLeaf)

    return Automerge.change(Automerge.clone(doc), (d) =>
      applyWriteOpsDefault(d, ops),
    )
  }

  const changed = { ...a, position: '架构师' }
  const moved = edit(original, [b, a])
  const edited = edit(original, [changed, b])
  const merged = Automerge.merge(moved, edited)
  const loaded = Automerge.load<typeof original>(Automerge.save(merged))

  expect(read(loaded)).toEqual({ items: [b, changed] })
  expect(read(Automerge.merge(edited, merged))).toEqual(read(loaded))

  expect(
    collectMissingResumeEntryIdPatches(loaded, normalizeResumeFormData(loaded)),
  ).toEqual([])

  const updated = { ...b, position: '主管' }

  expect(read(edit(loaded, [updated, changed])).items).toEqual([
    updated,
    changed,
  ])

  expect(read(edit(loaded, [changed])).items).toEqual([changed])

  const inserted = { entryId: 'c', companyName: '丙', position: '实习' }
  const visible = edit(loaded, [inserted, b, { ...changed, hidden: false }])

  expect(
    read(Automerge.load<typeof original>(Automerge.save(visible))).items,
  ).toEqual([inserted, b, { ...changed, hidden: false }])

  const deleted = edit(original, [b])

  expect(read(deleted).items).toEqual([b])

  // 同一条已被另一副本删除，Automerge 的删除胜出，修改绝不能落到下一条。
  expect(
    read(
      Automerge.merge(Automerge.clone(deleted), edit(original, [changed, b])),
    ).items,
  ).toEqual([b])

  expect(
    read(Automerge.merge(deleted, edit(original, [a, updated]))).items,
  ).toEqual([updated])
})

it('已声明字段数组有条目标识时，即便调用方没提供栏目也不能按下标改写身份', () => {
  const a = { entryId: 'a', schoolName: '甲', hidden: true }
  const b = { entryId: 'b', schoolName: '乙' }
  const plan = planRemoteFormSync({ items: [a, b] }, { items: [b] }, ['items'])

  expect(plan.fieldUpdates).toEqual([])

  expect(plan.fieldArrayOperations).toContainEqual({
    type: 'remove',
    path: 'items',
    entryId: 'a',
    index: 0,
  })
})
