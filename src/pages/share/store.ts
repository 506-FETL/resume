import { useState } from 'react'
import useShareStore from '@/modules/share/flows/store'

// 只保留本次查询的选择。访问统计或设置刷新后，详情直接读取最新记录。
export function useLinkSelection() {
  const shares = useShareStore((state) => state.pageShares)
  const query = useShareStore((state) => state.pageQueryKey)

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
