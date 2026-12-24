// 连续编辑只补写最后一份 HTML，退出编辑器时用 flush 立即写回。
export interface DebouncedMirror<T> {
  run: (arg: T) => void
  flush: () => void
  cancel: () => void
}

export function createDebouncedMirror<T>(
  fn: (arg: T) => void,
  wait: number,
): DebouncedMirror<T> {
  let timer: ReturnType<typeof setTimeout> | null = null
  let hasPending = false
  let lastArg: T

  function clear() {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }

    hasPending = false
  }

  return {
    run(arg: T) {
      lastArg = arg
      hasPending = true

      if (timer !== null) {
        clearTimeout(timer)
      }

      timer = setTimeout(() => {
        timer = null
        hasPending = false
        fn(lastArg)
      }, wait)
    },
    flush() {
      if (hasPending) {
        const arg = lastArg

        clear()
        fn(arg)
      }
    },
    cancel() {
      clear()
    },
  }
}
