import { KIND_LABEL } from '@/features/experience-sources/utils'
import type { ExperienceSource } from '@/lib/experience-sources/types'
import { experiencePreviewKind } from '../../../../supabase/functions/shared/experience-file-formats'

// 名称只决定格式标识，打开时仍按实际原件选择预览方式。
export function fileMark({
  kind,
  name,
}: Pick<ExperienceSource, 'kind' | 'name'>) {
  const label = kind === 'markdown' ? 'MD' : KIND_LABEL[kind]
  const match = name.match(/^(.+)\.([a-z0-9]{1,5})$/i)

  if (kind === 'paste' || !match)
    return { type: kind, label, title: name, suffix: '' }

  const suffix = match[2].toUpperCase()
  const inferred = suffix === 'DOC' ? 'docx' : experiencePreviewKind(name)
  const type = kind === 'file' ? (inferred ?? kind) : kind

  const useSuffix =
    kind === 'file' || kind === 'spreadsheet' || kind === 'image'

  const format = useSuffix ? suffix : label
  const showExtension = format === suffix && inferred

  return {
    type,
    label: format,
    title: showExtension ? match[1] : name,
    suffix: showExtension ? '.' + match[2] : '',
  }
}
