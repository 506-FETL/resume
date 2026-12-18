import { useSyncExternalStore } from 'react'

const mediaQuery =
  typeof window === 'undefined'
    ? null
    : window.matchMedia('(prefers-reduced-motion: reduce)')

const subscribers = new Set<() => void>()

function notify() {
  subscribers.forEach((onChange) => onChange())
}

function subscribe(onChange: () => void) {
  if (!subscribers.size) mediaQuery?.addEventListener('change', notify)

  subscribers.add(onChange)

  return () => {
    subscribers.delete(onChange)

    if (!subscribers.size) mediaQuery?.removeEventListener('change', notify)
  }
}

function getSnapshot() {
  return mediaQuery?.matches ?? false
}

function getServerSnapshot() {
  return false
}

// Motion 12 的同名 hook 只读取挂载时的偏好；这里订阅系统设置的后续变化。
export function useReducedMotion() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}
