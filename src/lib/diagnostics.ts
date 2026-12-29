type Operation =
  | 'render'
  | 'script'
  | 'rejection'
  | 'startup'
  | 'lcp'
  | 'request'
  | 'save'
  | 'projection'
  | 'cleanup'

type Result = 'ok' | 'failed' | 'cancelled'

type Sample = { op: Operation; result: Result; ms: number }

const samples: Sample[] = []
let enabled = false

export function record(op: Operation, result: Result, ms = 0) {
  if (!enabled) return
  if (samples.length >= 100) samples.shift()

  samples.push({ op, result, ms: Math.max(0, Math.round(ms)) })
}

// 只用于预热、资源回收，或主调用已经单独呈现失败的后台分支。
function reportFailure(operation: Operation) {
  return (error: unknown) => {
    const cancelled =
      (error instanceof DOMException || error instanceof Error) &&
      (error.name === 'AbortError' ||
        error.name === 'CancelledError' ||
        error.message === 'CancelledError')

    record(operation, cancelled ? 'cancelled' : 'failed')

    if (import.meta.env.DEV && !import.meta.env.TEST && !cancelled)
      console.warn('后台操作失败', operation)

    return undefined
  }
}

export const backgroundFailure = {
  request: reportFailure('request'),
  script: reportFailure('script'),
  render: reportFailure('render'),
  save: reportFailure('save'),
  cleanup: reportFailure('cleanup'),
  projection: reportFailure('projection'),
}

export function startDiagnostics() {
  try {
    if (enabled || window.sessionStorage.getItem('gresume:diagnostics') !== '1')
      return
  } catch {
    return
  }

  enabled = true

  Object.defineProperty(window, 'gresumeDiagnostics', {
    configurable: true,
    value: () => samples.map((sample) => ({ ...sample })),
  })

  window.addEventListener('error', () => record('script', 'failed'))

  window.addEventListener('unhandledrejection', () =>
    record('rejection', 'failed'),
  )

  if (
    typeof PerformanceObserver !== 'undefined' &&
    PerformanceObserver.supportedEntryTypes?.includes(
      'largest-contentful-paint',
    )
  ) {
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        record('lcp', 'ok', entry.startTime)
    })

    observer.observe({ type: 'largest-contentful-paint', buffered: true })
  }
}

// 只记固定枚举和耗时。参数、错误正文、路由、账户和文件名均不进入样本。
export const measureRequest: typeof fetch = async (input, init) => {
  if (!enabled) return fetch(input, init)

  const start = performance.now()

  try {
    const response = await fetch(input, init)

    record('request', response.ok ? 'ok' : 'failed', performance.now() - start)

    return response
  } catch (error) {
    record(
      'request',
      (error instanceof DOMException || error instanceof Error) &&
        error.name === 'AbortError'
        ? 'cancelled'
        : 'failed',
      performance.now() - start,
    )

    throw error
  }
}

export async function measureSave<T>(save: () => Promise<T>) {
  if (!enabled) return save()

  const start = performance.now()

  try {
    const result = await save()

    record('save', 'ok', performance.now() - start)

    return result
  } catch (error) {
    record('save', 'failed', performance.now() - start)

    throw error
  }
}
