import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { combinedCoverage } from '../frontend-coverage/report.mjs'

test('分片分别携带源码，合并后保留全量分母，分片缺失或重复时失败', async (t) => {
  mkdirSync('tests/.cache', { recursive: true })

  const root = mkdtempSync('tests/.cache/coverage-test-')

  t.after(() => rmSync(root, { recursive: true, force: true }))

  const unit = join(root, 'coverage-final.json')
  const output = join(root, 'report')
  const shards = ['1', '2'].map((name) => join(root, name))
  const data = {}
  const code = 'const x = 1\n'

  for (const [index, dir] of shards.entries()) {
    mkdirSync(dir)

    const file = join(root, index + '.js')
    const absolute = resolve(file)

    writeFileSync(file, code)
    writeFileSync(join(dir, 'source.js'), code)

    writeFileSync(
      join(dir, index + '.json'),
      JSON.stringify([
        {
          path: '/' + file,
          source: 'source.js',
          functions: [
            {
              functionName: '',
              ranges: [{ startOffset: 0, endOffset: code.length, count: 1 }],
              isBlockCoverage: true,
            },
          ],
        },
      ]),
    )

    data[absolute] = {
      path: absolute,
      statementMap: {
        0: { start: { line: 1, column: 10 }, end: { line: 1, column: 11 } },
      },
      s: { 0: 0 },
      fnMap: {},
      f: {},
      branchMap: {},
      b: {},
    }
  }

  writeFileSync(unit, JSON.stringify(data))

  const full = await combinedCoverage(unit, shards, output)
  const partial = await combinedCoverage(unit, [shards[0]], output)

  assert.equal(full.pct, 100)
  assert.equal(partial.pct, 50)
  assert.equal(partial.total, full.total)

  await assert.rejects(
    combinedCoverage(unit, [shards[0], shards[0]], output),
    /重复/,
  )

  const empty = join(root, 'empty')

  mkdirSync(empty)

  await assert.rejects(
    combinedCoverage(unit, [...shards, empty], output),
    /空分片/,
  )
})
