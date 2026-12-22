import { useEffect, useRef, useState, type ReactNode } from 'react'

interface Props {
  number: number
  initialPage: number
  aspect?: number
  children: (onAspect: (aspect: number) => void) => ReactNode
}

// 保留纸张占位，离开阅读窗口后释放画布和图片。
export function Sheet({ number, initialPage, aspect, children }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(number === initialPage)
  const [ratio, setRatio] = useState<number>()

  useEffect(() => {
    const node = ref.current!

    const observer = new IntersectionObserver(
      ([entry]) => setVisible(entry.isIntersecting),
      {
        root: node.closest('[data-experience-reading-scroll]'),
        rootMargin: '180px 0px',
      },
    )

    observer.observe(node)

    return () => observer.disconnect()
  }, [])

  return (
    <div
      ref={ref}
      data-reader-page={number}
      style={{ aspectRatio: ratio ?? aspect ?? 210 / 297 }}
      className='relative shrink-0 bg-white shadow-sm ring-1 ring-black/10'
    >
      {visible && children(setRatio)}
    </div>
  )
}
