import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.103.0'
import type { ExperienceInput } from '../protocol/input.ts'
import type { ExperienceSourceReference } from '../../shared/experience-source-contract.ts'
import { fail } from '../protocol/errors.ts'

export async function searchExperienceSources(
  admin: SupabaseClient,
  owner: string,
  input: Extract<ExperienceInput, { action: 'search' }>,
): Promise<unknown | Response> {
  if (!input.sourceIds.length) return { matches: [] }

  let references = input.references

  const [sourceResult, versionResult] = await Promise.all([
    admin
      .from('experience_sources')
      .select('id,name')
      .eq('owner_id', owner)
      .eq('status', 'ready')
      .in('id', input.sourceIds),
    references?.length
      ? admin
          .from('experience_source_versions')
          .select('id,source_id,file_name')
          .eq('owner_id', owner)
          .in(
            'id',
            references.map((ref) => ref.versionId),
          )
      : references
        ? Promise.resolve({ data: [], error: null })
        : Promise.resolve(null),
  ])

  const { data: sources, error: sourceError } = sourceResult

  if (sourceError) throw sourceError
  if (new Set(input.sourceIds).size !== sources?.length)
    fail('source_not_found', '选中的资料不存在或暂时无法读取。', 404)

  const fileCandidates: ExperienceSourceReference[] = []

  if (references && versionResult) {
    const { data: versions, error } = versionResult

    if (error) throw error

    const byVersion = new Map(versions?.map((version) => [version.id, version]))

    if (
      references.some(
        (ref) => byVersion.get(ref.versionId)?.source_id !== ref.sourceId,
      )
    )
      fail('version_not_found', '选中的资料版本不存在。', 404)

    if (input.searchFilesByName) {
      const names = new Map(sources.map((source) => [source.id, source.name]))
      const query = input.query.toLowerCase()

      references = references.filter((ref) => {
        const fileName = byVersion.get(ref.versionId)!.file_name

        if (!fileName) return true

        const name = names.get(ref.sourceId)!

        if (
          fileCandidates.length < input.limit &&
          (name.toLowerCase().includes(query) ||
            fileName.toLowerCase().includes(query))
        )
          fileCandidates.push({
            sourceId: ref.sourceId,
            versionId: ref.versionId,
            name,
          })

        return false
      })

      if (!references.length) return { matches: [], fileCandidates }
    }
  }

  const { data, error } = await admin.rpc('search_experience_sources', {
    p_owner: owner,
    p_source_ids: input.sourceIds,
    p_query: input.query,
    p_limit: input.limit,
    p_references: references ?? null,
  })

  if (error) throw error

  return {
    matches: data,
    ...(input.searchFilesByName ? { fileCandidates } : {}),
  }
}
