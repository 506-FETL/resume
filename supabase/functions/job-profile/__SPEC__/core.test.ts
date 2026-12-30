import { strict as assert } from 'node:assert'
import { validateJobProfile } from '../core.ts'

Deno.test('JD 字段去掉首尾空白后仍须匹配原文', () => {
  const text = '上海，招聘前端工程师'

  const profile = validateJobProfile(
    { position: ' 前端工程师\n', company: '  ' },
    text,
  )

  assert.equal(profile.position, '前端工程师')
  assert.equal(profile.company, null)

  const partial = validateJobProfile(
    { location: '上海', position: '后端工程师', extra: true, salary: 42 },
    text,
  )

  assert.equal(partial.location, '上海')
  assert.equal(partial.position, null)
  assert.equal(partial.salary, null)
  assert.throws(() => validateJobProfile([], text))
})
