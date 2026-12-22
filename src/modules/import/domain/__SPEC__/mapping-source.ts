import {
  normalizeImportLines,
  type ImportMapping,
} from '../../../../../supabase/functions/shared/resume-import-contract'

export function mappingSource(text: string) {
  const lines = normalizeImportLines(text)

  function span(line: number, value: string) {
    const start = lines[line].indexOf(value)

    if (start < 0) throw new Error(`第 ${line} 行找不到 ${value}`)

    return { line, start, end: start + value.length }
  }

  const mapping: ImportMapping = { basics: {}, entries: [], sections: [] }

  return { lines, span, mapping }
}
