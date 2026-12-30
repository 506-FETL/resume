import { useEffect, useState } from 'react'
import {
  brandClientId,
  type BrandMatch,
  searchBrands,
} from '@/modules/tracker/public/company-brand'

export function useBrandSearch(query: string, open: boolean) {
  const name = query.trim()
  const [request, setRequest] = useState<{ name: string } | null>(null)

  const [result, setResult] = useState<{
    request: { name: string }
    matches: BrandMatch[]
    error?: boolean
  }>()

  const enabled = Boolean(open && name && brandClientId())
  const active = enabled && request?.name === name ? request : null

  useEffect(() => {
    if (!active) {
      setRequest(null)
      setResult(undefined)

      return
    }

    const controller = new AbortController()

    searchBrands(active.name, controller.signal)
      .then((matches) => {
        if (!controller.signal.aborted) setResult({ request: active, matches })
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setResult({ request: active, matches: [], error: true })
      })

    return () => controller.abort()
  }, [active])

  const ready = result?.request === active ? result : undefined

  return {
    enabled,
    search: () => setRequest({ name }),
    matches: ready?.matches,
    busy: Boolean(active && !ready),
    message: ready?.error
      ? '搜索失败，请重试'
      : ready?.matches.length === 0
        ? '没有匹配的标志'
        : '',
  }
}
