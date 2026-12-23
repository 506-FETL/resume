import { FORM_DATA_KEYS } from '../../contracts/fields'
import { RESUME_RENDER_SELECTOR } from '../../contracts/persisted-fields'
import { readOwnedResumeRow } from './read-owned-row'

export function readOwnedResumeForm(id: string, owner: string) {
  return readOwnedResumeRow(id, owner, FORM_DATA_KEYS.join(','))
}

// 预览只读当前模板引用，缺失时由显示端选择默认值，避免改写修订。
export function readOwnedRenderSource(
  id: string,
  owner: string,
  signal: AbortSignal,
) {
  return readOwnedResumeRow(id, owner, RESUME_RENDER_SELECTOR, signal)
}
