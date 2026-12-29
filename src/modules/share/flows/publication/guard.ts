import { readShareGeneration } from '@/modules/share/store'

export function captureSubmission() {
  const generation = readShareGeneration()

  return {
    generation,
    assertCurrent() {
      if (readShareGeneration() !== generation)
        throw new Error('登录状态已变更，请重新加载')
    },
  }
}
