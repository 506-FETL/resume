import { expect, type Locator } from '@playwright/test'

/** 按动画进度抽帧，避免在不同帧率下错过换层瞬间。 */
export async function expectPaperToTuck(
  preview: Locator,
  side: 'left' | 'right',
) {
  const frames = await preview.evaluate((folio) => {
    const paper = folio.querySelector<HTMLElement>('.history-departing')!
    const stack = folio.querySelector<HTMLElement>('.history-paper')!
    const stage = folio.getBoundingClientRect()

    const animations = folio
      .getAnimations({ subtree: true })
      .filter(
        (item) =>
          item instanceof CSSAnimation &&
          item.animationName.startsWith('history-'),
      )

    return [0.05, 0.37, 0.6, 0.98].map((progress) => {
      for (const animation of animations)
        animation.currentTime =
          Number(animation.effect!.getTiming().duration) * progress

      const old = paper.getBoundingClientRect()
      const current = stack.getBoundingClientRect()
      const style = getComputedStyle(paper)

      const matrix = new DOMMatrixReadOnly(style.transform)

      return {
        slidesFlat:
          matrix.is2D &&
          matrix.a === 1 &&
          matrix.b === 0 &&
          matrix.c === 0 &&
          matrix.d === 1 &&
          Math.abs(matrix.f) < paper.offsetWidth * 0.08,
        centered:
          Math.abs(current.x + current.width / 2 - stage.x - stage.width / 2) <
          1,
        opacity: Number(style.opacity),
        depth: Number(style.zIndex) - Number(getComputedStyle(stack).zIndex),
        offset:
          (old.left + old.width / 2 - stage.left - stage.width / 2) /
          paper.offsetWidth,
        gap: Math.max(old.left - current.right, current.left - old.right),
      }
    })
  })

  const [start, edge, behind, end] = frames
  const direction = side === 'right' ? 1 : -1

  expect(start.depth).toBeGreaterThan(0)

  expect(
    frames.every(
      (frame) => frame.centered && frame.slidesFlat && frame.opacity === 1,
    ),
  ).toBe(true)

  expect(edge.offset * direction).toBeGreaterThan(0.45)
  expect(edge.gap).toBeGreaterThan(0)
  expect(behind.depth).toBeLessThan(0)
  expect(behind.gap).toBeLessThan(0)
  expect(behind.offset * direction).toBeGreaterThan(0.1)
  expect(Math.abs(end.offset)).toBeLessThan(0.05)
}
