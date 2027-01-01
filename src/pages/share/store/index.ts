import { useState } from 'react'
import { useManagement } from '../hooks/use-management'

// 只保留本次查询的选择。访问统计或设置刷新后，详情直接读取最新记录。
export function useLinkSelection() {
  const { pageShares: shares, pageQueryKey: query } = useManagement()

  const [selection, setSelection] = useState<{
    query: string | null
    id: string
  } | null>(null)

  const current =
    (selection?.query === query &&
      shares.find((link) => link.id === selection.id)) ||
    shares[0]

  return { current, choose: (id: string) => setSelection({ query, id }) }
}
