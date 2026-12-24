export type TemplateErrorCode =
  | 'INVALID_BINDING'
  | 'INVALID_DEFINITION'
  | 'VERSION_NOT_FOUND'
  | 'UNSUPPORTED_CAPABILITY'
  | 'REFERENCE_MISMATCH'
  | 'LOAD_FAILED'
  | 'RESOURCE_LIMIT'

export class TemplateResolutionError extends Error {
  readonly code: TemplateErrorCode
  constructor(code: TemplateErrorCode, message: string) {
    super(message)
    this.name = 'TemplateResolutionError'
    this.code = code
  }
}
