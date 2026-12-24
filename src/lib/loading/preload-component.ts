export function preloadComponent<T>(
  importModule: () => Promise<{ default: T }>,
) {
  let ready: T | undefined
  let request: ReturnType<typeof importModule> | undefined

  return {
    get ready() {
      return ready
    },
    load() {
      request ??= importModule().then(
        (module) => {
          ready = module.default

          return module
        },
        (error: unknown) => {
          request = undefined

          throw error
        },
      )

      return request
    },
  }
}
