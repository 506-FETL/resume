export function scheduleBackground(
  task: Promise<unknown>,
  eventName = 'background_task_failed',
) {
  const guarded = task.catch(() => {
    console.error(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: 'error',
        event: eventName,
      }),
    )
  })

  const runtime = globalThis as typeof globalThis & {
    EdgeRuntime?: { waitUntil(task: Promise<unknown>): void }
  }

  runtime.EdgeRuntime?.waitUntil(guarded)
}
