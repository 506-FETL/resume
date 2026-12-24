import { createContext } from 'react'

// 测量源通过 portal 挂到 body，必须和卡片里的纸页使用同一字体。
export const ResumeThumbnailContext = createContext(false)
