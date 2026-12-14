import type { GlobalOptions, Options } from 'canvas-confetti'
import type React from 'react'

export async function startConfetti(
  ref: React.RefObject<HTMLButtonElement | null>,
  options?: Options & GlobalOptions & { canvas?: HTMLCanvasElement },
) {
  if (!ref.current) return

  try {
    const { default: confetti } = await import('canvas-confetti')

    if (!ref.current) return

    const rect = ref.current.getBoundingClientRect()
    const x = rect.left + rect.width / 2
    const y = rect.top + rect.height / 2

    await confetti({
      ...options,
      origin: {
        x: x / window.innerWidth,
        y: y / window.innerHeight,
      },
    })
  } catch (error) {
    console.error('Confetti button error:', error)
  }
}
