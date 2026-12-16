export function adjacentCard(
  key: string,
  current: number,
  count: number,
  grid: HTMLElement,
) {
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  if (key === 'ArrowLeft') return Math.max(0, current - 1)
  if (key === 'ArrowRight') return Math.min(count - 1, current + 1)
  if (key !== 'ArrowUp' && key !== 'ArrowDown') return null

  const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length
  const next = current + (key === 'ArrowDown' ? columns : -columns)

  return next >= 0 && next < count ? next : current
}
