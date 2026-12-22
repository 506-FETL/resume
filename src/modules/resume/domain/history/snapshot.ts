export function trimToNull(value: string | null | undefined) {
  const nextValue = value?.trim()

  return nextValue || null
}

export function sortObjectKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => sortObjectKeys(item))
  }

  if (value && typeof value === 'object') {
    return Object.keys(value as Record<string, unknown>)
      .sort()
      .reduce<Record<string, unknown>>((result, key) => {
        result[key] = sortObjectKeys((value as Record<string, unknown>)[key])

        return result
      }, {})
  }

  return value
}

export function stableSerialize(value: unknown) {
  return JSON.stringify(sortObjectKeys(value))
}
