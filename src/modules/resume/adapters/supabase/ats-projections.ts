import type {
  ReadResumeReportSelection,
  ResumeReportLabel,
  ResumeReportOption,
  ResumeReportScore,
} from '../../contracts/report-projections'
import {
  atsReportWithResume,
  atsScoreReference,
  resumeWithAtsReport,
} from '@/lib/transport/supabase/ats-reports'
import supabase from '@/lib/transport/supabase/client'

export const readResumeReportSelection: ReadResumeReportSelection = async (
  owner,
  resumeId,
) => {
  if (resumeId) {
    const { data, error } = await supabase
      .from('resume_config')
      .select(resumeWithAtsReport)
      .eq('user_id', owner)
      .eq('resume_id', resumeId)
      .eq('reports.user_id', owner)
      .order('created_at', { ascending: false, referencedTable: 'reports' })
      .order('id', { ascending: false, referencedTable: 'reports' })
      .limit(1, { referencedTable: 'reports' })
      .maybeSingle<ResumeReportLabel & { reports: unknown[] }>()

    if (error) throw error
    if (!data) return { report: null, resume: null }

    const { reports, ...resume } = data

    return { report: reports[0] ?? null, resume }
  }

  const { data, error } = await supabase
    .from('ats')
    .select(atsReportWithResume)
    .eq('user_id', owner)
    .eq('resume.user_id', owner)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle<
      Record<string, unknown> & { resume: ResumeReportLabel | null }
    >()

  if (error) throw error
  if (!data) return { report: null, resume: null }

  const { resume, ...report } = data

  return { report, resume }
}

const OPTION_FIELDS = 'resume_id,display_name,created_at,updated_at'

const OPTION_WITH_SCORE = `${OPTION_FIELDS},${atsScoreReference}`

function cloudPage(
  owner: string,
  offset: number,
  pageSize: number,
  includeReports: boolean,
) {
  return supabase
    .from('resume_config')
    .select(includeReports ? OPTION_WITH_SCORE : OPTION_FIELDS)
    .eq('user_id', owner)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(offset, offset + pageSize)
}

type CloudOption = Omit<ResumeReportOption, 'report'> & {
  reports?: ResumeReportScore[]
}

export async function readResumeReportOptions(
  owner: string,
  offset: number,
  pageSize: number,
) {
  const result = await cloudPage(owner, offset, pageSize, true)
    .eq('reports.user_id', owner)
    .order('created_at', { referencedTable: 'reports', ascending: false })
    .order('id', { referencedTable: 'reports', ascending: false })
    .limit(1, { referencedTable: 'reports' })
    .overrideTypes<CloudOption[], { merge: false }>()

  // 检测记录暂不可读时仍允许选择简历；只对本批降级。
  const { data, error } = result.error
    ? await cloudPage(owner, offset, pageSize, false).overrideTypes<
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
