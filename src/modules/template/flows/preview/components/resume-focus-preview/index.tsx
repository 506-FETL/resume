import type {
  ResumePreviewEntry,
  ResumePreviewRequest,
} from '../../preview-types'
import { AnimatePresence, motion, inView, useIsPresent } from 'motion/react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { PaperSkeleton } from '@/components/loading-skeleton'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { CONTENT_SWITCH, DURATION, EASE } from '@/lib/motion'
import { useResumePreviewStore } from '../../preview-cache'
import { capturePreviewDate, resumePreviewKey } from '../../preview-types'

export default function ResumeFocusPreview({
  accountId,
  resumeId,
  updatedAt,
  templateBinding,
  referenceDate,
  thumbnail = false,
}: ResumePreviewRequest) {
  const previewRef = useRef<HTMLDivElement>(null)
  const [entered, setEntered] = useState(false)
  const present = useIsPresent()

  const request = useMemo(
    () =>
      capturePreviewDate({
        accountId,
        resumeId,
        updatedAt,
        templateBinding,
        thumbnail,
        referenceDate,
      }),
    [accountId, resumeId, updatedAt, templateBinding, thumbnail, referenceDate],
  )

  const key = resumePreviewKey(request)
  const entry = useResumePreviewStore((state) => state.entries[key])
  const acquire = useResumePreviewStore((state) => state.acquire)
  const retry = useResumePreviewStore((state) => state.retry)

  useEffect(() => {
    if (!present || !previewRef.current) return

    // 放大框无需等待视口通知，打开时立即按简历字体排版。
    if (!request.thumbnail) return acquire(request)

    let release: (() => void) | undefined

    const stop = inView(previewRef.current, () => {
      release = acquire(request)
      setEntered(true)

      return () => {
        release?.()
        release = undefined
      }
    })

    return () => {
      stop()
      release?.()
    }
  }, [acquire, present, request, key])

  return (
    <div
      ref={previewRef}
      className='pointer-events-none relative self-start sm:row-span-2 sm:self-center [&_button]:pointer-events-auto'
      data-resume-preview-state={entry?.status ?? 'idle'}
    >
      <div className='relative aspect-[210/297] w-full overflow-hidden rounded-sm bg-white shadow-md'>
        {!thumbnail || entered ? (
          <PreviewContent key={key} entry={entry} onRetry={() => retry(key)} />
        ) : (
          <PaperSkeleton label='正在加载简历预览' compact className='h-full' />
        )}
      </div>
    </div>
  )
}

export function PreviewContent({
  entry,
  onRetry,
}: {
  entry: ResumePreviewEntry | undefined
  onRetry?: () => void
}) {
  const reduceMotion = useReducedMotion()
  const [cachedOnMount] = useState(entry?.status === 'ready')
  const paperRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const ready = entry?.status === 'ready'
  const paper = ready ? entry.paper : null

  useLayoutEffect(() => {
    const element = paperRef.current

    if (!element) return

    if (cachedOnMount) setWidth(element.clientWidth)

    const observer = new ResizeObserver(([entry]) => {
      setWidth(entry.contentRect.width)
    })

    observer.observe(element)

    return () => observer.disconnect()
  }, [cachedOnMount])

  return (
    <div ref={paperRef} className='absolute inset-0'>
      {paper && (
        <motion.div
          inert
          aria-hidden
          initial={
            cachedOnMount || reduceMotion ? false : { opacity: 0, scale: 0.98 }
          }
          animate={{ opacity: 1, scale: 1 }}
          transition={{
            duration: reduceMotion ? 0 : DURATION.base,
            ease: EASE.out,
          }}
          className='pointer-events-none absolute inset-0'
        >
          <div
            className='origin-top-left'
            style={{
              width: paper.width,
              height: paper.height,
              transform: `scale(${width / paper.width})`,
            }}
            // 来源是预览引擎已渲染纸页的 DOM 快照，不能传入外部 HTML。
            // eslint-disable-next-line @eslint-react/dom/no-dangerously-set-innerhtml
            dangerouslySetInnerHTML={{ __html: paper.html }}
          />
        </motion.div>
      )}
      <AnimatePresence initial={false} mode='wait'>
        {!ready && (
          <motion.div
            key={entry?.status === 'error' ? 'error' : 'loading'}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{
              opacity: 0,
              transition: {
                ...CONTENT_SWITCH.exit,
                duration: reduceMotion ? 0 : CONTENT_SWITCH.exit.duration,
              },
            }}
            transition={{
              duration: reduceMotion ? 0 : DURATION.fast,
              ease: EASE.out,
            }}
            className='absolute inset-0 flex flex-col items-center justify-center gap-2 px-2 text-center text-xs text-neutral-500'
            role={entry?.status === 'error' ? 'status' : undefined}
          >
            {entry?.status !== 'error' && (
              <PaperSkeleton
                label='正在加载简历预览'
                className='absolute inset-0 h-full'
                compact
              />
            )}
            {entry?.status === 'error' && <span>预览暂时不可用</span>}
            {entry?.status === 'error' && (
              <Button
                variant='link'
                size='sm'
                className='text-neutral-700'
                onClick={
                  entry.reload ? () => window.location.reload() : onRetry
                }
              >
                {entry.reload ? '刷新页面' : '重试'}
              </Button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
