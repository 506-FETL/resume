import { expect, it } from 'vitest'
import { next as Automerge } from '@automerge/automerge'
import { planRemoteFormSync } from '@/modules/resume/application/document/form-remote-sync'
import { classifyLeaf } from '@/modules/resume/application/document/classify-leaf'
import { buildWriteOps } from '@/modules/resume/application/document/write-plan'
import { applyWriteOpsDefault } from '../apply-write-ops'
import { mapCaretByDiff } from '@/flows/collaboration/hooks/collab/text-caret-diff'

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
