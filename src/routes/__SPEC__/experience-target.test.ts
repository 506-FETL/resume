import assert from 'node:assert/strict'
import { test } from 'vitest'
import { getExperienceTarget } from '../experience-target'

test('经历深链以 URL 中的目标为准，不混入上一次导航的版本和区块', () => {
  const state = { sourceId: 'old', versionId: 'v1', blockId: 'b1' }

  assert.deepEqual(getExperienceTarget('', state), state)

  assert.deepEqual(getExperienceTarget('?sourceId=new&blockId=b2', state), {
    sourceId: 'new',
    versionId: undefined,
    blockId: 'b2',
  })

  assert.equal(getExperienceTarget('?sourceId=', state), null)
  assert.equal(getExperienceTarget('', null), null)
})
