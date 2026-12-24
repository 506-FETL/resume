import { expect, type Locator } from '@playwright/test'

async function samplePaper(preview: Locator, progress: number[]) {
  return preview.evaluate((folio, times) => {
    const paper = folio.querySelector<HTMLElement>('.history-departing')!
    const face = folio.querySelector<HTMLElement>('.history-paper-face')!
    const stack = folio.querySelector<HTMLElement>('.history-paper')!
    const panel = folio.closest('.history-stage')!
    const actions = panel.querySelector('.history-actions')!
    const stage = folio.getBoundingClientRect()

    const animations = panel
      .getAnimations({ subtree: true })
      .filter(
        (item) =>
          item instanceof CSSAnimation &&
          item.animationName.startsWith('history-'),
      )

    const duration = Math.max(
      ...animations.map((item) => Number(item.effect!.getTiming().duration)),
    )

    const read = (node: HTMLElement) => {
      const style = getComputedStyle(node)

      const matrix = new DOMMatrixReadOnly(
        style.transform === 'none' ? undefined : style.transform,
      )

      return {
        offset: matrix.e / node.offsetWidth,
        angle: (Math.atan2(matrix.b, matrix.a) * 180) / Math.PI,
        opacity: Number(style.opacity),
        top: node.getBoundingClientRect().top,
      }
    }

    return times.map((time) => {
      for (const animation of animations)
        animation.currentTime = duration * time

      const current = stack.getBoundingClientRect()

      return {
        duration,
        gap: current.top - actions.getBoundingClientRect().bottom,
        centered:
          Math.abs(current.x + current.width / 2 - stage.x - stage.width / 2) <
          1,
        old: read(paper),
        ink: Number(getComputedStyle(paper.firstElementChild!).opacity),
        next: read(face),
      }
    })
  }, progress)
}

async function expectPaperChange(preview: Locator, side: 'left' | 'right') {
  const frames = await samplePaper(
    preview,
    [0, 0.12, 0.24, 0.26, 0.4, 0.65, 0.99],
  )

  const [start, early, , , middle, , end] = frames
  const direction = side === 'right' ? 1 : -1

  expect(start.duration).toBeLessThanOrEqual(300)
  expect(start.ink).toBeGreaterThan(0)
  expect(early.ink).toBeLessThan(start.ink)
  expect(middle.old.offset * direction).toBeGreaterThan(0.04)
  expect(middle.next.offset * direction).toBeLessThan(0)
  expect(middle.next.opacity).toBeGreaterThan(0.5)
  expect(middle.old.opacity).toBeGreaterThan(0.8)

  for (const frame of frames) {
    expect(frame.centered).toBe(true)
    expect(frame.ink * frame.next.opacity).toBe(0)

    for (const sheet of [frame.old, frame.next]) {
      expect(Math.abs(sheet.offset)).toBeLessThan(0.1)
      expect(Math.abs(sheet.angle)).toBeLessThan(4)
    }
  }

  expect(end.old.opacity).toBeLessThan(0.01)
  expect(end.next.opacity).toBe(1)
  expect(end.next.offset).toBeCloseTo(0)
  expect(end.next.angle).toBeCloseTo(0)

  return start
}

export async function expectHistoryMotion(
  preview: Locator,
  stop: (n: number) => Locator,
) {
  const page = preview.page()
  const zoom = preview.getByRole('button', { name: '放大预览' })
  const leaving = preview.locator('.history-departing')

  await page.emulateMedia({ reducedMotion: 'no-preference' })

  await expect(page.locator('.history-motion-surface').first()).toHaveAttribute(
    'data-reduced-motion',
    'false',
  )

  const freeze = await page.addStyleTag({
    content: '.history-stage * { animation-play-state: paused !important; }',
  })

  await stop(6).click()
  await expect(preview).toContainText('历史正文6')
  await expect(leaving).toContainText('历史正文4')
  await expectPaperChange(preview, 'right')
  await expect(zoom).toBeVisible()

  // 在新稿还没落正时反向选择，下一帧应沿用它当前的位置和透明度。
  const [interrupted] = await samplePaper(preview, [0.35])

  await stop(4).click()
  await expect(preview).toContainText('历史正文4')
  await expect(leaving).toContainText('历史正文6')

  const reverse = await expectPaperChange(preview, 'left')

  expect(reverse.old.offset).toBeCloseTo(interrupted.next.offset, 3)
  expect(reverse.old.angle).toBeCloseTo(interrupted.next.angle, 2)
  expect(reverse.ink).toBeCloseTo(interrupted.next.opacity, 2)

  await page.setViewportSize({ width: 390, height: 844 })
  await expect(zoom).toBeVisible()

  const top = await preview
    .locator('.history-paper')
    .evaluate((node) => node.getBoundingClientRect().top)

  await stop(3).click()
  await expect(leaving).toContainText('历史正文4')
  await expect(zoom).toBeVisible()

  const [first, moving, last] = await samplePaper(preview, [0, 0.12, 0.99])

  expect(first.old.top).toBeCloseTo(top, 0)
  expect(moving.old.top).toBeLessThan(first.old.top)
  expect(moving.old.top).toBeGreaterThan(last.next.top)
  expect(first.gap).toBeCloseTo(last.gap, 0)
  expect(moving.gap).toBeCloseTo(last.gap, 0)

  await stop(4).click()
  await expect(leaving).toContainText('历史正文3')
  await expect(zoom).toBeVisible()

  const [returning] = await samplePaper(preview, [0.1])

  expect(returning.gap).toBeCloseTo(last.gap, 0)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(leaving).toHaveCount(0)
  await expect(preview.locator('.history-paper-face')).toHaveCSS('opacity', '1')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await stop(4).press('ArrowRight')
  await expect(stop(3)).toBeFocused()
  await expect(preview).toContainText('历史正文3')
  await expect(leaving).toHaveCount(0)
  await stop(3).press('ArrowLeft')
  await expect(stop(4)).toBeFocused()
  await expect(preview).toContainText('历史正文4')
  await expect(leaving).toHaveCount(0)

  await freeze.evaluate((node) => {
    node.parentNode?.removeChild(node)
  })

  await page.setViewportSize({ width: 1440, height: 844 })
  await expect(zoom).toBeVisible()
  await stop(6).click()
  await expect(preview).toContainText('历史正文6')
  await expect(leaving).toHaveCount(0)
  await stop(4).click()
  await expect(preview).toContainText('历史正文4')
  await expect(leaving).toHaveCount(0)
}
