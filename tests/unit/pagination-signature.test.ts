import { expect, test } from 'vitest'
import { hash, hashPrefix } from '@/components/resume/pagination/utils/metrics'

test('长段只计算一次公共前缀，各行断点签名与原有整串哈希一致', () => {
  const prefix = '0.1.5:' + '简历👩‍💻e\u0301'.repeat(512) + ':'
  const seed = hashPrefix(prefix)

  for (const line of [0, 1, 9, 10, 100, 999]) {
    for (const suffix of [String(line), line + ':end']) {
      expect(hash(suffix, seed)).toBe(hash(prefix + suffix))
    }
  }
})
