import { resumeTemplateSource } from './index'
import {
  getDefaultTemplateSelection as select,
  resolveDefaultTemplateBinding as resolve,
} from '../../application/runtime/default-selection'

export function getDefaultTemplateSelection(source = resumeTemplateSource) {
  return select(source)
}

export function resolveDefaultTemplateBinding(
  binding: unknown,
  source = resumeTemplateSource,
) {
  return resolve(binding, source)
}
