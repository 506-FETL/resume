import { record } from '@/lib/diagnostics'

// 观察者只接收已经确认的事实。监听失败不能改变调用方的写入结果。
export async function observe(effect: () => unknown) {
  try {
    await effect()
  } catch {
    if (import.meta.env.DEV && !import.meta.env.TEST)
      console.warn('后台观察者执行失败')

    record('projection', 'failed')
  }
}

export function createObservers<Args extends unknown[]>() {
  type Listener = (...args: Args) => void

  const listeners = new Set<Listener>()

  function subscribe(listener: Listener) {
    listeners.add(listener)

    return () => {
      listeners.delete(listener)
    }
  }

  function publish(...args: Args) {
    for (const listener of [...listeners]) observe(() => listener(...args))
  }

  return { publish, subscribe }
}
