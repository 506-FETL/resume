type TimedOperation = 'request' | 'save'

type Operation =
  | TimedOperation
  | 'render'
  | 'script'
  | 'rejection'
  | 'startup'
  | 'lcp'
  | 'projection'
  | 'cleanup'

type Result = 'ok' | 'failed' | 'cancelled'

interface Sample {
  op: Operation
  result: Result
  ms: number
}

declare global {
  interface Window {
    gresumeDiagnostics?: () => Sample[]
  }
}

const SAMPLE_LIMIT = 100
const samples: Sample[] = []
let enabled = false

function diagnosticsRequested() {
  try {
    return sessionStorage.getItem('gresume:diagnostics') === '1'
  } catch {
    return false
  }
}

function observeLcp() {
  const type = 'largest-contentful-paint'

  if (!window.PerformanceObserver?.supportedEntryTypes?.includes(type)) return

  const observer = new PerformanceObserver((list) => {
    for (const { startTime } of list.getEntries()) {
      record('lcp', 'ok', startTime)
    }
  })

  observer.observe({ type, buffered: true })
}

export function startDiagnostics() {
  if (enabled || !diagnosticsRequested()) return

  enabled = true

  window.gresumeDiagnostics = () => structuredClone(samples)

  window.addEventListener('error', () => record('script', 'failed'))

  window.addEventListener('unhandledrejection', () =>
    record('rejection', 'failed'),
  )

  observeLcp()
}

// 样本只保留固定枚举和耗时，不记录请求参数、正文或错误详情。
export function record(op: Operation, result: Result, ms = 0) {
  if (!enabled) return

  if (samples.length >= SAMPLE_LIMIT) samples.shift()

  samples.push({ op, result, ms: Math.max(0, Math.round(ms)) })
}

function failureResult(
  source: TimedOperation | 'background',
  error: unknown,
): Result {
  // 请求中止时服务端可能已写入，未收到回执的保存仍记为失败。
  if (source === 'save') return 'failed'

  if (!(error instanceof Error || error instanceof DOMException)) {
    return 'failed'
  }

  if (error.name === 'AbortError') return 'cancelled'

  const queryCancelled =
    error.name === 'CancelledError' || error.message === 'CancelledError'

  return source === 'background' && queryCancelled ? 'cancelled' : 'failed'
}

async function measure<T>(
  op: TimedOperation,
  run: () => Promise<T>,
  classify?: (value: T) => Result,
) {
  if (!enabled) return run()

  const start = performance.now()

  const finish = (result: Result) =>
    record(op, result, performance.now() - start)

  try {
    const value = await run()

    finish(classify?.(value) ?? 'ok')

    return value
  } catch (error) {
    finish(failureResult(op, error))

    throw error
  }
}

export const measureRequest: typeof fetch = (input, init) =>
  measure(
    'request',
    () => fetch(input, init),
    ({ ok }) => (ok ? 'ok' : 'failed'),
  )

export function measureSave<T>(save: () => Promise<T>) {
  return measure('save', save)
}

// 只用于预热、资源回收，或主调用已经单独呈现失败的后台分支。
function reportFailure(op: Operation) {
  return (error: unknown): undefined => {
    const result = failureResult('background', error)

    record(op, result)

    if (import.meta.env.DEV && !import.meta.env.TEST && result === 'failed') {
      console.warn('后台操作失败', op)
    }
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
