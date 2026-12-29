import { bindOpening } from '@/app/first-open/handoff'
import type { StoreApi } from 'zustand'
import { paths } from '@/routes/policy'
import { isEmptyLibrary } from '@/modules/resume/library/store/selection/empty'

function firstResult<T>(
  store: StoreApi<T>,
  check: (state: T) => boolean | undefined,
  signal: AbortSignal,
) {
  return new Promise<boolean>((resolve) => {
    if (signal.aborted) return resolve(false)

    const stop = store.subscribe(read)

    function read() {
      const result = check(store.getState())

      if (result === undefined) return

      stop()
      resolve(result)
    }

    signal.addEventListener(
      'abort',
      () => {
        stop()
        resolve(false)
      },
      { once: true },
    )

    read()
  })
}

async function emptyPage(path: string, signal: AbortSignal) {
  if (path === paths.library) {
    const { default: library } = await import('@/modules/resume/library/store')

    return firstResult(
      library,
      (state) => {
        if (state.libraryError || state.libraryAccountId) return false
        if (state.libraryItems.length || state.libraryCountsError) return false
        // 明细和计数分别返回。空页写入时，加载标志可能尚未在 finally 中清除。
        if (isEmptyLibrary(state)) return true
        if (
          state.libraryHasLoaded &&
          !state.libraryLoading &&
          !state.libraryCountsLoading
        )
          return false
      },
      signal,
    )
  }

  const { default: workspace } = await import('@/pages/index/store')

  return firstResult(
    workspace,
    ({ accountId, local, cloud }) => {
      if (accountId || local.error || cloud.error) return false
      if (local.hasLoaded && cloud.hasLoaded)
        return !local.total && !cloud.total
    },
    signal,
  )
}

export function prepareFirstResume(container: HTMLElement, path: string) {
  const template = document.querySelector<HTMLTemplateElement>('#first-resume')

  if (!template) return

  try {
    if (localStorage.getItem('sidebarOpen') === 'false') return
  } catch {
    return
  }

  const gate = new AbortController()
  let handoff: ReturnType<typeof bindOpening> | undefined

  const ready = Promise.all([
    import('@/modules/identity/store'),
    emptyPage(path, gate.signal),
  ])
    .then(([{ default: account }, empty]) => {
      if (
        !empty ||
        gate.signal.aborted ||
        account.getState().authStatus !== 'anonymous'
      )
        return

      const hadOpening = !!container.querySelector('#workspace-opening')

      container.replaceChildren(template.content)
      handoff = bindOpening(container)

      const stop = account.subscribe((state) => {
        if (state.authStatus !== 'anonymous') {
          handoff?.()
          handoff = undefined
          container.replaceChildren()
        }
      })

      gate.signal.addEventListener('abort', stop, { once: true })

      // 两次动画帧回调也可能早于合成器提交。首屏实际显示后再移交焦点和滚动位置。
      if (document.visibilityState !== 'visible') return

      return new Promise<void>((resolve) => {
        if (
          hadOpening ||
          !window.PerformanceObserver?.supportedEntryTypes?.includes('paint')
        ) {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))

          return
        }

        const paint = new PerformanceObserver((entries) => {
          if (!entries.getEntriesByName('first-contentful-paint').length) return

          paint.disconnect()
          resolve()
        })

        gate.signal.addEventListener('abort', () => paint.disconnect(), {
          once: true,
        })

        paint.observe({ type: 'paint', buffered: true })
      })
    })
    .catch(() => {
      /* 由正式页处理加载失败与重试。 */
    })

  return {
    ready,
    get visible() {
      return !!handoff
    },
    get pendingPress() {
      return handoff?.waitForPress()
    },
    takeOver() {
      gate.abort()
      template.remove()

      return handoff?.()
    },
  }
}
