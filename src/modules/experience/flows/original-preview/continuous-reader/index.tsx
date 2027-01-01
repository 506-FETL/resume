import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { ReaderToolbar } from './toolbar'

interface Props {
  count: number
  initialPage?: number
  naturalWidth?: number
  sections?: HTMLElement[]
  children: (width: number) => ReactNode
}

export function ContinuousReader({
  count,
  initialPage = 1,
  naturalWidth = 816,
  sections,
  children,
}: Props) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const stackRef = useRef<HTMLDivElement>(null)
  const [page, setPage] = useState(initialPage)
  const [available, setAvailable] = useState(0)
  const [zoom, setZoom] = useState<number | 'fit'>()
  const reduced = useReducedMotion()
  const fit = Math.min(3, available / naturalWidth)
  const scale = zoom === 'fit' ? fit : (zoom ?? Math.min(fit, 1))
  const width = Math.round(naturalWidth * scale)
  const content = useMemo(() => children(width), [children, width])
  const anchorRef = useRef({ top: true, bottom: false, index: 0, fraction: 0 })
  const previousWidthRef = useRef(0)

  useLayoutEffect(() => {
    const area = viewportRef.current!

    const resize = () => {
      const padding = parseFloat(getComputedStyle(area).paddingLeft)

      setAvailable(Math.max(0, area.clientWidth - 2 * padding))
    }

    const observer = new ResizeObserver(resize)

    observer.observe(area)
    resize()

    return () => observer.disconnect()
  }, [])

  // 沙箱里的纸页坐标相对 iframe，其他查看器的纸页坐标相对视口。
  const pageTop = useCallback(
    (index: number) => {
      const host = stackRef.current!

      if (sections) return sections[index].getBoundingClientRect().top

      return (
        host.children[index].getBoundingClientRect().top -
        host.getBoundingClientRect().top
      )
    },
    [sections],
  )

  function jump(number: number) {
    const area = viewportRef.current!

    area.scrollTo({
      top: pageTop(number - 1),
      behavior: reduced || Math.abs(number - page) > 2 ? 'instant' : 'smooth',
    })
  }

  useLayoutEffect(() => {
    const area = viewportRef.current!

    if (!count || !width) return

    const old = previousWidthRef.current

    previousWidthRef.current = width

    function pageHeight(index: number) {
      const sheet = sections?.[index] ?? stackRef.current!.children[index]

      return sheet.getBoundingClientRect().height
    }

    if (!old && initialPage > 1) {
      area.scrollTop = pageTop(initialPage - 1)
    } else if (old && old !== width) {
      const { top, bottom, index, fraction } = anchorRef.current

      if (bottom) area.scrollTop = area.scrollHeight
      else if (!top) {
        area.scrollTop =
          pageTop(index) +
          pageHeight(index) * fraction +
          stackRef.current!.offsetTop -
          area.clientHeight / 2
      }

      area.scrollLeft *= width / old
    }

    function locate() {
      const top = area.scrollTop

      const center =
        top + area.clientHeight / 2 - (stackRef.current?.offsetTop ?? 0)

      let low = 0
      let high = count - 1

      if (top === 0) high = 0
      else if (top + area.clientHeight >= area.scrollHeight - 1) low = high

      while (low < high) {
        const mid = Math.ceil((low + high) / 2)

        if (pageTop(mid) <= center) low = mid
        else high = mid - 1
      }

      anchorRef.current = {
        top: top === 0,
        bottom: top > 0 && top + area.clientHeight >= area.scrollHeight - 1,
        index: low,
        fraction: (center - pageTop(low)) / Math.max(1, pageHeight(low)),
      }

      setPage(low + 1)
    }

    locate()
    area.addEventListener('scroll', locate, { passive: true })

    const observer = new ResizeObserver(locate)

    observer.observe(stackRef.current!)
    observer.observe(area)

    return () => {
      area.removeEventListener('scroll', locate)
      observer.disconnect()
    }
  }, [count, initialPage, width, pageTop, sections])

  return (
    <div
      data-continuous-reader
      className='flex h-[min(70dvh,54rem)] min-h-0 flex-col bg-muted/60'
    >
      <ReaderToolbar
        count={count}
        page={page}
        zoom={scale || 1}
        fit={fit}
        onZoom={setZoom}
        onJump={jump}
      />
      <div
        ref={viewportRef}
        data-experience-reading-scroll
        role='region'
        aria-label='原件预览'
        tabIndex={0}
        className='relative min-h-0 flex-1 overflow-auto overscroll-contain p-[10px] @min-[520px]/workspace:p-5 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60 [overflow-anchor:none]'
      >
        <div
          ref={stackRef}
          className='mx-auto flex flex-col gap-4'
          style={{ width: width || '100%' }}
        >
          {content}
        </div>
      </div>
    </div>
  )
}
