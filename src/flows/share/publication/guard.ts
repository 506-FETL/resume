import { readShareGeneration } from '../store'

// 表单提交先异步准备快照，再进入 store。整个过程绑定提交时的账户代次。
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
