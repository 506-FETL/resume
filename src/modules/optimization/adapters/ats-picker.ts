import supabase from '@/lib/transport/supabase/client'
import type { AtsResumeLabel } from './ats'
import { readOwnedResumeRow } from '@/modules/resume/adapters/supabase/read-owned-row'

export interface OptionScore {
  id: number
  overall_score: number | null
}

export interface AtsResumeOption extends AtsResumeLabel {
  created_at: string
  // undefined 表示检测记录未能读取；null 表示确实没有报告。
  report: OptionScore | null | undefined
}

const OPTION_FIELDS = 'resume_id,display_name,created_at,updated_at'

export async function readAtsResumeLabel(id: string, owner: string) {
  return (await readOwnedResumeRow(
    id,
    owner,
    'resume_id,display_name,updated_at',
  )) as unknown as AtsResumeLabel
}

function cloudPage(
  owner: string,
  offset: number,
  select: string,
  pageSize: number,
) {
  return supabase
    .from('resume_config')
    .select(select)
    .eq('user_id', owner)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(offset, offset + pageSize)
}

type CloudOption = Omit<AtsResumeOption, 'report'> & { reports?: OptionScore[] }

export async function readCloudAtsResumePage(
  owner: string,
  offset: number,
  pageSize: number,
) {
  const fields =
    OPTION_FIELDS +
    ',reports:ats!ats_resume_id_fkey(id,overall_score:summary->overall_score)'

  const result = await cloudPage(owner, offset, fields, pageSize)
    .eq('reports.user_id', owner)
    .order('created_at', { referencedTable: 'reports', ascending: false })
    .order('id', { referencedTable: 'reports', ascending: false })
    .limit(1, { referencedTable: 'reports' })
    .overrideTypes<CloudOption[], { merge: false }>()

  // 检测记录暂不可读时仍允许选择简历；只对本批降级。
  const { data, error } = result.error
    ? await cloudPage(owner, offset, OPTION_FIELDS, pageSize).overrideTypes<
        CloudOption[],
        { merge: false }
      >()
    : result

  if (error) throw error

  return {
    items: data.slice(0, pageSize).map(({ reports, ...resume }) => ({
      ...resume,
      report: reports ? (reports[0] ?? null) : undefined,
    })),
    hasMore: data.length > pageSize,
  }
}

export async function readMissingOptionScores(owner: string, ids: string[]) {
  const { data, error } = await supabase
    .from('latest_ats_reports')
    .select('id,resume_id,overall_score')
    .eq('user_id', owner)
    .in('resume_id', ids)
    .overrideTypes<(OptionScore & { resume_id: string })[], { merge: false }>()

  if (error) throw error

  return new Map(data.map((row) => [row.resume_id, row]))
}
