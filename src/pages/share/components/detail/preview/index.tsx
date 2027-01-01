import type { ShareViewResult } from '@/modules/share/contracts/share.types'
import type { ResumeDocumentState } from '@/modules/template/ui/pagination/types'
import { useEffect, useState, useMemo, useCallback, useRef } from 'react'
import { motion } from 'motion/react'
import { useErrorBoundary } from 'react-error-boundary'
import { ShareDetailSkeleton } from '@/app/page-skeletons/share'
import { buildTemplateResumeData } from '@/modules/template/ui/runtime/context/resume-data-context'
import ScaledReadonlyPreview from '@/modules/template/flows/components/resume/scaled-readonly-preview'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { CONTENT_SWITCH } from '@/lib/motion'
import Zoom from '../zoom'
import { fetchSharedResume } from '@/modules/share/adapters/view-service'

export default function Preview({
  token,
  title,
}: {
  token: string
  title: string
}) {
  const { showBoundary } = useErrorBoundary()
  const [result, setResult] = useState<ShareViewResult>()
  const documentRef = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)
  const reduced = useReducedMotion()

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller

    // 跳过同一轮渲染内已卸载的预览，避免为过时选择发起额外读取。
    queueMicrotask(async () => {
      if (signal.aborted) return

      try {
        // 使用公开投影的刷新请求，管理页预览不会增加访问次数。
        const data = await fetchSharedResume(token, undefined, {
          refresh: true,
          signal,
        })

        if (!signal.aborted) setResult(data)
      } catch (error) {
        if (!signal.aborted) showBoundary(error)
      }
    })

    return () => controller.abort()
  }, [token, showBoundary])

  const data = useMemo(
    () => result?.snapshot && buildTemplateResumeData(result.snapshot),
    [result],
  )

  const report = useCallback(
    ({ status, error }: ResumeDocumentState) => {
      if (status === 'error') showBoundary(new Error(error ?? '简历排版失败'))
      if (status === 'ready') setReady(true)
    },
    [showBoundary],
  )

  if (!result) return <ShareDetailSkeleton />

  if (
    result.unavailable ||
    result.needPassword ||
    !data ||
    !result.snapshot ||
    !result.templateDefinition
  )
    return (
      <p className='grid h-full place-items-center pb-12 text-sm text-muted-foreground'>
        {result.needPassword ? '此链接需要密码' : '分享链接已失效'}
      </p>
    )

  return (
    <div aria-busy={!ready} className='relative'>
      {!ready && (
        <div className='absolute inset-x-0 top-0'>
          <ShareDetailSkeleton />
        </div>
      )}
      <motion.div
        inert
        initial={false}
        animate={{ opacity: ready ? 1 : 0, y: ready || reduced ? 0 : 4 }}
        transition={{
          ...CONTENT_SWITCH.enter,
          duration: reduced ? 0 : CONTENT_SWITCH.enter.duration,
        }}
        className='pointer-events-none text-black'
      >
        <ScaledReadonlyPreview
          documentRef={documentRef}
          data={data}
          appearance={result.snapshot}
          definition={result.templateDefinition}
          projectionReferenceDate={result.projectionReferenceDate}
          onDocumentStateChange={report}
        />
      </motion.div>
      {ready && <Zoom documentRef={documentRef} title={title} />}
    </div>
  )
}
