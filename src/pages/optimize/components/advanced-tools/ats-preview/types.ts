export interface TextCheck {
  label: string
  hint?: string
  passed: boolean
}

export interface AtsPreviewResult {
  plainText: string
  checks: TextCheck[]
}
