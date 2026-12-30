import { useEffect, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams, useLocation } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { workspaceQueryClient } from '@/lib/data/query-client'
import { publishedPreview } from '@/modules/template/flows/catalog/utils'
import {
  linkedTemplateQuery,
  catalogEntryQuery,
} from '@/modules/template/store'
import { useTemplatePageStore } from '../../store'

export default function useLinkedPreview() {
  const [params, setParams] = useSearchParams()
  const clearedParamsRef = useRef<URLSearchParams | null>(null)
  const open = useTemplatePageStore((state) => state.previewOpen)
  const { key } = useLocation()
  const options = linkedTemplateQuery(params, key)
  const id = options.queryKey[1]
  const query = useQuery(options, workspaceQueryClient)
  const item = query.data
  const preview = item && publishedPreview(item, item.defaultExample, null)
  const missing = query.isSuccess && !item

  useEffect(() => {
    if (!params.has('preview') || clearedParamsRef.current === params) return
    if (!open && id) {
      if (!item || !preview) return

      workspaceQueryClient.setQueryData(
        catalogEntryQuery(item.templateId).queryKey,
        { item, listed: true },
      )

      useTemplatePageStore
        .getState()
        .showPreview(
          { ...item, defaultPreview: preview },
          item.defaultExample,
          null,
        )
    }

    clearedParamsRef.current = params
    setParams({}, { replace: true })
  }, [params, setParams, open, item, preview, id])

  if (open || !params.has('preview'))
    return { holdCatalog: open, feedback: null }
  if (query.isPending || (item && preview))
    return {
      holdCatalog: true,
      feedback: (
        <span role='status' className='sr-only'>
          正在打开指定模板
        </span>
      ),
    }

  return {
    holdCatalog: false,
    feedback: (
      <div role='alert' className='mx-5 mb-3 flex items-center gap-3 text-sm'>
        {missing
          ? '这套模板已下架或不存在，请选择其他模板。'
          : '暂时无法打开指定模板。'}
        {!missing && (
          <Button size='sm' variant='outline' onClick={() => query.refetch()}>
            重试
          </Button>
        )}
        <Button
          size='sm'
          variant='ghost'
          onClick={() => setParams({}, { replace: true })}
        >
          关闭
        </Button>
      </div>
    ),
  }
}
