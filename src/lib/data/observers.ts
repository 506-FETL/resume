import { record } from '@/lib/diagnostics'

const reportFailure = () => record('projection', 'failed')

// 观察者只接收已经确认的事实。同步异常与异步拒绝均不能改变调用方的写入结果。
export function observe(
  effect: () => unknown,
  failed: () => void = reportFailure,
) {
  const report = () => {
    if (import.meta.env.DEV && !import.meta.env.TEST)
      console.warn('后台观察者执行失败')

    failed()
  }

  try {
    Promise.resolve(effect()).catch(report)
  } catch {
    report()
  }
}

export function createObservers<Args extends unknown[]>(onError?: () => void) {
  type Listener = (...args: Args) => void

  const listeners = new Set<Listener>()
  const failures = new Set<() => void>(onError ? [onError] : [])

  const failed = () => {
    if (!failures.size) return reportFailure()

    for (const listener of failures) observe(listener)
  }

  function subscribe(listener: Listener) {
    listeners.add(listener)

    return () => {
      listeners.delete(listener)
    }
  }

  function onFailure(listener: () => void) {
    failures.add(listener)

    return () => {
      failures.delete(listener)
    }
  }

  function publish(...args: Args) {
    for (const listener of [...listeners])
      observe(() => listener(...args), failed)
  }

  return { publish, subscribe, onFailure }
}
