import type { DerivedStatus } from '../../contracts/schema/variant/types'
import { MAX_VARIANT_DEPTH } from '../../contracts/variant-draft'

type Source = { derived_status?: DerivedStatus | null }

export function isVariantSource(source: Source) {
  return !source.derived_status || source.derived_status === 'ready'
}

export function assertDerivationAllowed(source: Source, sourceDepth: number) {
  if (!isVariantSource(source))
    throw new Error('源简历尚未生成成功，请选择已完成的简历。')
  if (sourceDepth >= MAX_VARIANT_DEPTH)
    throw new Error('已达到派生层级上限，请基于原始简历派生。')
}
