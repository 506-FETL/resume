import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { OriginalPreviewPlaceholder } from '../../original-preview/placeholder'
import { Spinner } from '@/components/ui/spinner'
import type { ExperienceSourceReadResult } from '@/modules/experience/contracts/types'
import {
  readExperienceContent,
  type ExperienceContentResult,
} from '@/modules/experience/flows/read-content'
import ExperienceCitedBlock from '../cited-block'
import { experienceError } from '../utils'

function ReaderContent({
  sourceId,
  versionId,
  blockId,
  onLoaded,
  continuous,
}: {
  sourceId: string
  versionId?: string
  continuous?: boolean
  blockId?: string
  onLoaded?: (result: ExperienceSourceReadResult) => void
}) {
  const moreRef = useRef<HTMLButtonElement>(null)
  const [result, setResult] = useState<ExperienceContentResult | null>(null)
  const [page, setPage] = useState({ offset: 0, versionId, refresh: false })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller

    setLoading(true)
    setError(null)

    readExperienceContent({
      sourceId,
      ...page,
      signal,
      onMetadata: onLoaded,
    })
      .then((next) => {
        if (signal.aborted) return

        setResult((previous) =>
          page.offset === 0
            ? next
            : {
                ...next,
                blocks: [...(previous?.blocks ?? []), ...next.blocks].filter(
                  (block, index, blocks) =>
                    blocks.findIndex((item) => item.id === block.id) === index,
                ),
              },
        )

        onLoaded?.(next)
      })
      .catch((cause) => {
        if (!signal.aborted) setError(experienceError(cause))
      })
      .finally(() => {
        if (!signal.aborted) setLoading(false)
      })

    return () => controller.abort()
  }, [sourceId, page, onLoaded])

  const loadMore = useCallback(() => {
    if (result)
      setPage({
        offset: result.blocks.length,
        versionId: result.version.id,
        refresh: false,
      })
  }, [result])

  useEffect(() => {
    const more = moreRef.current

    if (!continuous || !more || loading || error || !result?.hasMore) return

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) loadMore()
      },
      { rootMargin: '200px 0px' },
    )

    observer.observe(more)

    return () => observer.disconnect()
  }, [continuous, result, loading, error, loadMore])

  const citedVersionId = versionId ?? result?.version.id

  return (
    <div className='mx-auto w-full max-w-3xl space-y-6 py-5'>
      {blockId && citedVersionId && (
        <ExperienceCitedBlock
          key={`${sourceId}:${citedVersionId}:${blockId}`}
          sourceId={sourceId}
          versionId={citedVersionId}
          blockId={blockId}
          onLoaded={onLoaded}
        />
      )}
      {blockId && <h3 className='text-sm font-medium'>完整原文</h3>}
      {result?.warning && (
        <p className='text-sm text-muted-foreground'>{result.warning}</p>
      )}
      {!result && loading ? <OriginalPreviewPlaceholder kind='text' /> : null}
      {result?.blocks.map((block, index) => (
        <section
          key={block.id}
          id={`experience-${block.id}`}
          className='scroll-mt-5'
        >
          <p className='mb-1.5 text-xs text-muted-foreground'>
            {block.page ? `第 ${block.page} 页 · ` : ''}第 {index + 1} 段
          </p>
          <p className='whitespace-pre-wrap break-words text-sm leading-[1.7] sm:text-base'>
            {block.text}
          </p>
        </section>
      ))}
      {error && (
        <div role='alert' className='space-y-2 text-sm'>
          <p className='text-destructive'>{error}</p>
          <Button
            variant='outline'
            onClick={() => setPage({ ...page, refresh: true })}
          >
            重新读取
          </Button>
        </div>
      )}
      {result?.hasMore && !error && (
        <Button
          variant='outline'
          ref={moreRef}
          disabled={loading}
          onClick={loadMore}
        >
          {loading && <Spinner />}继续读取原文
        </Button>
      )}
    </div>
  )
}

export function ExperienceSourceReader(
  props: Parameters<typeof ReaderContent>[0],
) {
  return (
    <ReaderContent
      key={`${props.sourceId}:${props.versionId ?? 'current'}:${props.blockId ?? ''}`}
      {...props}
    />
  )
}
