import {
  executeConfirmation,
  type ConfirmationPort,
  type ConfirmRequest,
} from '@/modules/assistant/application/confirm-bridge'

let active: ConfirmationPort | undefined

// 页面持有交互生命周期。一次提案从等待到写入完成使用同一组回调。
export function setConfirmHandler(
  decide: ConfirmationPort['decide'] | null,
  notify?: ConfirmationPort['notify'],
) {
  const binding = decide ? { decide, notify } : undefined

  active = binding

  return () => {
    if (active === binding) active = undefined
  }
}

export function requestConfirm(request: ConfirmRequest, signal?: AbortSignal) {
  return executeConfirmation(request, active, signal)
}
