import { TemplateResolutionError } from '../contracts/errors'

export { TemplateResolutionError }

export type { TemplateErrorCode } from '../contracts/errors'

export function asTemplateError(error: unknown): TemplateResolutionError {
  return error instanceof TemplateResolutionError
    ? error
    : new TemplateResolutionError('LOAD_FAILED', '模板资源加载失败，请重试')
}
