import { isCloudResumeId } from '../../contracts/identity'

export function mayHaveCommitted(status: number) {
  return status === 0 || status === 408 || status >= 500
}

export function assertCreatedResumeId(
  id: unknown,
  expected?: string,
): asserts id is string {
  if (!isCloudResumeId(id) || (expected && id !== expected))
    throw new Error('无法确认新简历的编号，请在简历库中核对')
}
