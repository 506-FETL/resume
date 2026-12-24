import { useEffect, useRef } from 'react'
import { motion } from 'motion/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'
import {
  CELL_SIZE,
  createSnow,
  fitSnow,
  stepSnow,
  type Snow,
  type SnowField,
} from './snow'

const STEP_MS = 100
const SNOW_COLOR = '#979893'
const LARGE_RADIUS = 1.35
const SMALL_RADIUS = 0.75

function measureLayout(host: HTMLElement, composer: HTMLElement) {
  let left = 0
  let top = 0

  // offset 不受位移动画影响，输入框移动途中也能得到最终位置。
  for (
    let node: HTMLElement | null = composer;
    node && node !== host;
    node = node.offsetParent as HTMLElement | null
  ) {
    left += node.offsetLeft
    top += node.offsetTop
  }

  const offsetY = (top % CELL_SIZE) - CELL_SIZE

  const field: SnowField = {
    columns: Math.max(1, Math.ceil(host.clientWidth / CELL_SIZE)),
    rows: Math.max(1, Math.ceil((host.clientHeight - offsetY) / CELL_SIZE)),
    ledge: {
      from: Math.floor(left / CELL_SIZE),
      to: Math.ceil((left + composer.offsetWidth) / CELL_SIZE) - 1,
      row: Math.round((top - offsetY) / CELL_SIZE) - 1,
    },
  }

  return { field, offsetY }
}

export default function Snowfall() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const reduceMotion = useReducedMotion()

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    const host = canvas?.parentElement
    const composer = host?.querySelector<HTMLElement>('[data-composer]')

    if (!canvas || !context || !host || !composer) return

    let snow: Snow | null = null
    let layout = measureLayout(host, composer)

    const draw = () => {
      if (!snow) return

      const ratio = window.devicePixelRatio || 1

      const dot = (column: number, row: number, large: boolean) => {
        const x = (column + 0.5) * CELL_SIZE
        const y = (row + 0.5) * CELL_SIZE
        const radius = large ? LARGE_RADIUS : SMALL_RADIUS

        context.moveTo(x + radius, y)
        context.arc(x, y, radius, 0, Math.PI * 2)
      }

      context.setTransform(1, 0, 0, 1, 0, 0)
      context.clearRect(0, 0, canvas.width, canvas.height)
      context.setTransform(ratio, 0, 0, ratio, 0, layout.offsetY * ratio)
      context.fillStyle = SNOW_COLOR
      context.beginPath()
      snow.flakes.forEach(({ column, row, large }) => dot(column, row, large))

      snow.settled.forEach(({ large }, column) =>
        dot(column, layout.field.ledge.row, large),
      )

      context.fill()
    }

    const fit = () => {
      const ratio = window.devicePixelRatio || 1
      const width = Math.round(host.clientWidth * ratio)
      const height = Math.round(host.clientHeight * ratio)

      if (canvas.width !== width) canvas.width = width
      if (canvas.height !== height) canvas.height = height

      layout = measureLayout(host, composer)

      snow = snow
        ? fitSnow(snow, layout.field, Math.random)
        : createSnow(layout.field, Math.random)

      draw()
    }

    const observer = new ResizeObserver(fit)

    // 输入框位置取决于沿途各层的尺寸，任一层变化都重新对齐积雪。
    for (
      let node: HTMLElement | null = composer;
      node;
      node = node === host ? null : node.parentElement
    )
      observer.observe(node)

    const timer = reduceMotion
      ? undefined
      : window.setInterval(() => {
          if (!snow || document.hidden) return

          snow = stepSnow(snow, layout.field, Math.random)
          draw()
        }, STEP_MS)

    return () => {
      observer.disconnect()
      window.clearInterval(timer)
    }
  }, [reduceMotion])

  return (
    <motion.canvas
      ref={canvasRef}
      data-snowfall
      aria-hidden
      className='pointer-events-none absolute inset-0 -z-10 size-full'
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{
        duration: reduceMotion ? 0 : DURATION.slow,
        ease: EASE.out,
      }}
    />
  )
}
