import cloneDeepWith from 'lodash/cloneDeepWith'

export function sanitizeDeep<T>(value: T): T {
  return cloneDeepWith(value, (val) => {
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      return Object.fromEntries(
        Object.entries(val).filter(([, v]) => v !== undefined),
      )
    }
  }) as T
}
