import { useLayoutEffect } from 'react'

// 完整页面挂载后再交还焦点和此前的点击，避免强制同步渲染。
export function FinishOpening({ resume }: { resume: () => void }) {
  useLayoutEffect(resume, [resume])

  return null
}
