import type { ReactElement } from 'react'

// 只在本次站内跳转期间传递缓存键，历史记录和本地存储不保存纸页。
let opening: ReactElement | null = null

export function setEditorOpening(paper: ReactElement | null) {
  opening = paper
}

export function getEditorOpening() {
  return opening
}
