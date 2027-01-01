import useUserStore from '@/modules/identity/store'

// 未确认身份时保留骨架，只有明确的匿名状态才跳转。
export function useProfileAccount() {
  return useUserStore((state) =>
    state.authStatus === 'anonymous' ? null : (state.currentUser ?? undefined),
  )
}
