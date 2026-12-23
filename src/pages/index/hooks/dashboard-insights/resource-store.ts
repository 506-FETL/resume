import { WorkspaceReadError } from '@/modules/workspace/contracts/read-error'
import { create } from 'zustand'
import type { DashboardResource } from './types'

export function createDashboardResource<T>(
  empty: T,
  fetcher: (owner: string) => Promise<T>,
) {
  const initial = { data: empty, loading: true, error: null, hasLoaded: false }
  let owner: string | null = null
  let pending: Promise<T> | undefined

  const useResource = create<DashboardResource<T>>(() => ({
    ...initial,
    retry() {
      if (owner) load(owner)
    },
  }))

  // 同一访客返回时复用完整状态，避免为五项空统计重复通知订阅者。
  const anonymous = {
    ...useResource.getInitialState(),
    loading: false,
    hasLoaded: true,
  }

  function load(accountId: string | null, read = fetcher) {
    owner = accountId

    if (!owner) {
      useResource.setState(anonymous, true)

      return
    }

    if (pending) return

    const task = read(owner)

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

        const reason = error instanceof WorkspaceReadError ? error.reason : null

        // 合并读取不可用时才查单项。权限拒绝、超时或迟到响应均不触发补发。
        if (read !== fetcher && reason === 'batch-unavailable') {
          load(accountId)

          return
        }

        useResource.setState({
          ...(reason === 'denied' ? initial : {}),
          loading: false,
          error: '加载失败',
        })
      },
    )
  }

  function disconnect(clearData: boolean) {
    pending = undefined
    owner = null

    if (clearData) useResource.setState(initial)
  }

  return { useResource, load, disconnect }
}
