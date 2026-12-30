import type { VariantMetadata } from '../../contracts/schema/variant/types'
import { RESUME_RENDER_SELECTOR } from '../../contracts/persisted-fields'
import { readRenderedSnapshot } from './render-record'
import { readProjection } from './get-by-id'

interface VariantParentRow extends Record<string, unknown> {
  display_name?: string
  derived_metadata?: VariantMetadata | null
}

export async function readCloudVariantParent(id: string) {
  const row = await readProjection<VariantParentRow>(
    id,
    `${RESUME_RENDER_SELECTOR},display_name,derived_metadata,updated_at`,
  )

  return {
    snapshot: readRenderedSnapshot(row),
    displayName: row.display_name,
    metadata: row.derived_metadata,
  }
}
