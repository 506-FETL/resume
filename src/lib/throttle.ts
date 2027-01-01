// 窗口内只替换待发送的参数，不推迟计时器。协作滚动和流式输出都需要持续更新。
export function throttle<Args extends unknown[], Result>(
  callback: (...args: Args) => Result,
  wait: number,
  { leading = true, trailing = true } = {},
) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let pending: Args | undefined
  let last = -Infinity
  let result: Result | undefined

  function cancel() {
    clearTimeout(timer)
    timer = undefined
    pending = undefined
    last = -Infinity
  }

  function flush() {
    if (pending) {
      const args = pending

      cancel()
      last = Date.now()
      result = callback(...args)
    }

    return result
  }

  function run(...args: Args) {
    const remaining = leading ? wait - (Date.now() - last) : wait

    if (leading && (remaining <= 0 || remaining > wait)) {
      pending = args

      return flush()
    }
    if (trailing) {
      pending = args
      timer ??= setTimeout(flush, remaining)
    }

    return result
  }

  return Object.assign(run, { cancel, flush })
}
