import { create } from 'zustand'

// 升级 Dialog 的触发来源：超额自动弹出 / 用户主动点击「升级」
export type UpgradeDialogReason = 'quota_exceeded' | 'manual'

interface UpgradeDialogStore {
  open: boolean
  reason: UpgradeDialogReason
  openDialog: (reason: UpgradeDialogReason) => void
  setOpen: (open: boolean) => void
}

const useUpgradeDialogStore = create<UpgradeDialogStore>((set) => ({
  open: false,
  reason: 'manual',
  openDialog: (reason) => set({ open: true, reason }),
  setOpen: (open) => set({ open }),
}))

export default useUpgradeDialogStore
