import { throttle } from '@/lib/throttle'
import * as React from 'react'

interface ThrottleSettings {
  leading?: boolean | undefined
  trailing?: boolean | undefined
}

const defaultOptions: ThrottleSettings = {
  leading: false,
  trailing: true,
}

// 节流器保持稳定，回调通过 ref 读取最新闭包。
export function useThrottledCallback<Args extends unknown[], Result>(
  fn: (...args: Args) => Result,
  wait = 250,
  dependencies: React.DependencyList = [],
  options: ThrottleSettings = defaultOptions,
) {
  const fnRef = React.useRef(fn)
  const { leading = false, trailing = true } = options

  React.useEffect(() => {
    fnRef.current = fn
  }, [fn])

  const throttledCallback = React.useMemo(
    () =>
      throttle((...args: Args) => fnRef.current(...args), wait, {
        leading,
        trailing,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [wait, leading, trailing, ...dependencies],
  )

  React.useEffect(
    () => () => {
      throttledCallback.cancel()
    },
    [throttledCallback],
  )

  return throttledCallback
}

export default useThrottledCallback
