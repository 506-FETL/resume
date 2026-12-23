export function getToolResultState(result: unknown) {
  if (result && typeof result === 'object') {
    if ('error' in result) return 'error'
    if ('cancelled' in result && result.cancelled) return 'cancelled'
  }

  return 'result'
}
