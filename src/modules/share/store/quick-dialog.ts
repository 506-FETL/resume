import { create } from 'zustand'

interface QuickShare {
  target: { resumeId: string; resumeName: string | null } | null
  openDialog: (resumeId: string, resumeName: string | null) => void
  closeDialog: () => void
}

// 访客简历库也渲染操作入口。打开弹窗时再加载云端分享和查询模块。
const useQuickShare = create<QuickShare>((set) => ({
  target: null,
  openDialog: (resumeId, resumeName) =>
    set({ target: { resumeId, resumeName } }),
  closeDialog: () => set({ target: null }),
}))

export function getQuickResumeId() {
  return useQuickShare.getState().target?.resumeId ?? null
}

export default useQuickShare
