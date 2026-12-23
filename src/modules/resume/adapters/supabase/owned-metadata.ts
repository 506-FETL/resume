import { readOwnedResumeRow } from './read-owned-row'

export async function readOwnedResumeName(id: string, owner: string) {
  const row = await readOwnedResumeRow(id, owner, 'display_name')

  return String(row.display_name || '未命名简历')
}

export async function readOwnedResumeRevision(id: string, owner: string) {
  const row = await readOwnedResumeRow(id, owner, 'updated_at')

  return row.updated_at
}

export async function readOwnedResumeLabel(id: string, owner: string) {
  const row = await readOwnedResumeRow(
    id,
    owner,
    'resume_id,display_name,updated_at',
  )

  return {
    resume_id: row.resume_id as string,
    display_name: row.display_name as string,
    updated_at: row.updated_at as string,
  }
}
