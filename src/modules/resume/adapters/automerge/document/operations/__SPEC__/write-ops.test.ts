import { it, expect, vi } from 'vitest'
import { setLeaf } from '@/modules/resume/adapters/automerge/document/set-leaf'
import { applyWriteOps, getIn } from '../apply-write-ops.core'

it('首次写入缺失栏目时创建父数组，文字类型不符回退到叶子写入，删除时保持顺序', () => {
  const doc = {}
  const path = ['work_experience', 'items']
  const deps = { setLeaf, updateText: vi.fn() }

  expect(getIn(doc, path)).toBeUndefined()

  applyWriteOps(
    doc,
    [
      { kind: 'arrayDeleteAt', path, index: 0 },
      { kind: 'arrayPush', path, value: { name: null } },
      { kind: 'updateText', path: [...path, 0, 'name'], value: '甲' },
      { kind: 'arrayPush', path, value: { name: '乙' } },
      { kind: 'setLeaf', path: [...path, 0, 'name'], value: undefined },
      { kind: 'arrayDeleteAt', path, index: 1 },
    ],
    deps,
  )

  expect(doc).toEqual({ work_experience: { items: [{ name: '甲' }] } })
  expect(deps.updateText).not.toHaveBeenCalled()

  applyWriteOps(
    doc,
    [{ kind: 'updateText', path: [...path, 0, 'name'], value: '丙' }],
    deps,
  )

  expect(deps.updateText).toHaveBeenCalledWith(doc, [...path, 0, 'name'], '丙')
})
