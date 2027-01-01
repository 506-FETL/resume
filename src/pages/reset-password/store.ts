import type { RecoveryStatus } from './types'
import { create } from 'zustand'
import {
  hasAuthCallback,
  recoveryCallback,
} from '@/modules/identity/adapters/callback'
import {
  authorizeRecovery,
  updateRecoveryPassword,
} from '@/modules/identity/adapters/recovery'
import { INVALID_RECOVERY_MESSAGE } from './const'
import { validateRecoveryPassword } from './utils'

interface RecoveryStore {
  status: RecoveryStatus
  error: string | null
  submitting: boolean
  shouldRedirect: boolean
  finishNavigation: () => void
  initialize: () => Promise<void>
  submit: (password: string, confirmation: string) => Promise<boolean>
}

let initialization: Promise<void> | undefined

const expectsRecovery =
  recoveryCallback.isResetPage || recoveryCallback.isRecovery

export const useRecoveryStore = create<RecoveryStore>((set, get) => ({
  status: hasAuthCallback ? 'checking' : 'idle',
  error: null,
  submitting: false,
  shouldRedirect: false,
  finishNavigation: () => set({ shouldRedirect: false }),
  initialize: () => {
    if (!hasAuthCallback) return Promise.resolve()

    // 邮件验证码只能消费一次，重复挂载共享初始化结果。
    initialization ??= authorizeRecovery()
      .then((ready) => {
        if (ready) set({ status: 'ready', shouldRedirect: true })
        else if (expectsRecovery || recoveryCallback.hasError)
          set({
            status: 'invalid',
            error: INVALID_RECOVERY_MESSAGE,
            shouldRedirect: true,
          })
        else set({ status: 'idle' })
      })
      .catch(() =>
        set({
          status: 'invalid',
          error: INVALID_RECOVERY_MESSAGE,
          shouldRedirect: true,
        }),
      )

    return initialization
  },
  submit: async (password, confirmation) => {
    if (get().submitting || get().status !== 'ready') return false

    const validationError = validateRecoveryPassword(password, confirmation)

    if (validationError) {
      set({ error: validationError })

      return false
    }

    set({ submitting: true, error: null })

    try {
      await updateRecoveryPassword(password)
      set({ status: 'success' })

      return true
    } catch {
      set({ error: '密码重置失败，请稍后重试。' })

      return false
    } finally {
      set({ submitting: false })
    }
  },
}))
