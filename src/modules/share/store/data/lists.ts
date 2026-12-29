export function addPending(ids: string[], shareId: string) {
  return ids.includes(shareId) ? ids : [...ids, shareId]
}

export function removePending(ids: string[], shareId: string) {
  return ids.filter((id) => id !== shareId)
}
