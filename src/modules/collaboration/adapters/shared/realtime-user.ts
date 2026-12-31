export function createRealtimeUserId(): number {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.getRandomValues === 'function'
  ) {
    return crypto.getRandomValues(new Uint32Array(1))[0]
  }

  return Date.now() + Math.floor(Math.random() * 1000)
}
