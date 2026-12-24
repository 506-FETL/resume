import { EventEmitter } from 'node:events'
import type { Page } from '@playwright/test'
import { measure } from '../../support/playwright/coverage'
import { expect, test } from 'vitest'
import { mergeHits, remainingLines } from '../../frontend-coverage/merge.ts'

const at = (line: number, column = 0) => ({ start: { line, column } })
const fn = { decl: at(3), loc: at(4) }
const branch = { type: 'if', loc: at(7), locations: [at(7, 3), at(9)] }

test('两个环境的编号不同，同一行的不同列不能串计，浏览器独有的包装不改变分母', () => {
  const target = {
    statementMap: { a: at(1), b: at(1, 2), c: at(2) },
    s: { a: 1, b: 0, c: 0 },
    fnMap: { f: fn },
    f: { f: 0 },
    branchMap: { q: branch },
    b: { q: [2, 0] },
  }

  mergeHits(target, {
    statementMap: { z: at(1, 2), a: at(99) },
    s: { z: 3, a: 5 },
    fnMap: { g: fn },
    f: { g: 1 },
    branchMap: { v: branch },
    b: { v: [0, 4] },
  })

  expect(target.s).toEqual({ a: 1, b: 3, c: 0 })
  expect(target.f).toEqual({ f: 1 })
  expect(target.b).toEqual({ q: [2, 4] })
})

test('任一侧位置重复、函数体位置不同或分支次序不同均不认定命中', () => {
  const target = {
    statementMap: { a: at(1), b: at(1), c: at(2) },
    s: { a: 0, b: 0, c: 0 },
    fnMap: { f: fn },
    f: { f: 0 },
    branchMap: { q: branch },
    b: { q: [0, 0] },
  }

  const before = structuredClone(target)

  mergeHits(target, {
    statementMap: { x: at(1), y: at(2), z: at(2) },
    s: { x: 1, y: 1, z: 1 },
    fnMap: { g: { ...fn, loc: at(6) } },
    f: { g: 1 },
    branchMap: { v: { ...branch, locations: [at(9), at(7, 3)] } },
    b: { v: [1, 1] },
  })

  expect(target).toEqual(before)
})

test('精确按总行数判断 95%，显示四舍五入不能使门槛提前通过', () => {
  expect(remainingLines({ covered: 18999, total: 20000 })).toBe(1)
  expect(remainingLines({ covered: 19, total: 20 })).toBe(0)
  expect(remainingLines({ covered: 19, total: 21 })).toBe(1)

  expect(() => remainingLines({ covered: 0, total: 0 })).toThrow(
    '没有前端可执行行',
  )
})

test('取得快照后先停止收集，连接关闭时不会再读取新脚本', async () => {
  const cdp = Object.assign(new EventEmitter(), {
    send: async (method: string) => {
      if (method === 'Debugger.getScriptSource')
        throw new Error('快照后不应再读源码')

      return { result: [] }
    },
    detach: async () => {
      expect(cdp.listenerCount('Debugger.scriptParsed')).toBe(0)

      cdp.emit('Debugger.scriptParsed', {
        scriptId: '2',
        url: 'http://localhost/src/late.ts',
        hash: 'late',
      })
    },
  })

  const page = {
    context: () => ({ newCDPSession: async () => cdp }),
    isClosed: () => false,
  } as unknown as Page

  const stop = await measure(page, 'tests/.cache', 'http://localhost')

  expect(cdp.listenerCount('Debugger.scriptParsed')).toBe(1)
  expect(await stop()).toEqual([])
})
