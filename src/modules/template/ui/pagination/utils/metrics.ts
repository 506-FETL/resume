export function hashPrefix(value: string, seed = 2166136261) {
  let result = seed

  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index)
    result = Math.imul(result, 16777619)
  }

  return result >>> 0
}

export function hash(value: string, seed?: number) {
  return hashPrefix(value, seed).toString(36)
}

export function isVisible(element: Element) {
  const targetWindow = element.ownerDocument.defaultView

  if (!targetWindow) return false

  const style = targetWindow.getComputedStyle(element)

  return (
    style.display !== 'none' &&
    style.visibility !== 'hidden' &&
    style.contentVisibility !== 'hidden'
  )
}

export function roundMetric(value: number) {
  return Math.round(value * 100) / 100
}
