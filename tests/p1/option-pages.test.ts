import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  createOptionPages,
  optionPageKey,
} from '../../src/lib/data/option-pages.ts'

test('候选有关键词时共用查询，空搜按时间和按名称区分，分页与账号各自隔离', async () => {
  const pages = createOptionPages<string>()
  const name = optionPageKey('a', 1, '', '', 0, 'name')
  const recent = optionPageKey('a', 1, '', '', 0, 'recent')
  const keyword = optionPageKey('a', 1, '', '开发', 0, 'name')

  assert.notEqual(name, recent)
  assert.notEqual(name, optionPageKey('a', 1, '', '', 1))
  assert.notEqual(name, optionPageKey('a', 3, '', '', 0))
  assert.notEqual(name, optionPageKey('b', 1, '', '', 0))

  const same = optionPageKey('a', 1, '', '开发', 0, 'recent')
  let count = 0

  const load = async () => {
    count++

    return ['开发']
  }

  await Promise.all([pages.load(keyword, load), pages.load(same, load)])
  await pages.load(keyword, load)
  assert.equal(count, 1)
  assert.deepEqual(pages.store.getState().get(same)?.items, ['开发'])
})

test('版本定向失效时不清空其他简历，迟到响应不能覆盖新页，错误支持重试', async () => {
  const pages = createOptionPages<number>()
  const a = optionPageKey('a', 1, 'resume-1', '', 0)
  const b = optionPageKey('a', 1, 'resume-2', '', 0)
  let finish!: (rows: number[]) => void

  const old = pages.load(
    a,
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )

  await pages.load(b, async () => [2])
  pages.clear('resume-1')

  await pages.load(a, async () => {
    throw new Error('读取失败')
  })

  assert.equal(pages.store.getState().get(a)?.error, true)
  await pages.load(a, async () => [3], true)
  finish([1])
  await old
  assert.deepEqual(pages.store.getState().get(a)?.items, [3])
  assert.deepEqual(pages.store.getState().get(b)?.items, [2])
  pages.clear()
  assert.equal(pages.store.getState().size, 0)
})
