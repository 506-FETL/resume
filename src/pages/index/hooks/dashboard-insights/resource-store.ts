import { WorkspaceReadError } from '@/modules/workspace/contracts/read-error'
import { create } from 'zustand'
import type { DashboardResource } from './types'

export function createDashboardResource<T>(empty: T) {
  const initial = { data: empty, loading: true, error: null, hasLoaded: false }
  let retryRead: (() => Promise<T>) | undefined
  let pending: Promise<T> | undefined

  const useResource = create<DashboardResource<T>>(() => ({
    ...initial,
    retry() {
      if (retryRead) load(retryRead)
    },
  }))

  // 同一访客返回时复用完整状态，避免为五项空统计重复通知订阅者。
  const anonymous = {
    ...useResource.getInitialState(),
    loading: false,
    hasLoaded: true,
  }

  function load(read?: () => Promise<T>) {
    if (!read) {
      retryRead = undefined
      pending = undefined
      useResource.setState(anonymous, true)

      return
    }

    if (pending) return

    const task = read()

    retryRead = read
    pending = task
    useResource.setState({ loading: true, error: null })

    task.then(
      (data) => {
        if (pending !== task) return

        pending = undefined
        useResource.setState({ data, loading: false, hasLoaded: true })
      },
      (error) => {
        if (pending !== task) return

        pending = undefined

        const denied =
          error instanceof WorkspaceReadError && error.reason === 'denied'

        useResource.setState({
          ...(denied ? initial : {}),
          loading: false,
          error: '加载失败',
        })
      },
    )
  }

  function disconnect(clearData: boolean) {
    pending = undefined
    retryRead = undefined

    if (clearData) useResource.setState(initial)
  }

  return { useResource, load, disconnect }
}
