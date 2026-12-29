import { afterEach, expect, test, vi } from 'vitest'
import { recordOperationMetric } from '../../../supabase/functions/shared/monitor/operation-metrics'

afterEach(() => vi.unstubAllGlobals())

function record(env: Record<string, string | undefined>) {
  vi.stubGlobal('Deno', { env: { get: (key: string) => env[key] } })

  const waitUntil = vi.fn()

  vi.stubGlobal('EdgeRuntime', { waitUntil })

  const rpc = vi.fn().mockResolvedValue({ error: null })

  recordOperationMetric(
    { rpc },
    {
      requestId: 'request',
      functionName: 'resume-share',
      operation: 'read',
      outcome: 'success',
      status: 200,
      durationMs: 12,
    },
  )

  return { rpc, waitUntil }
}

test('无告警订阅或仅配置文件清理时，业务请求不向数据库写指标', () => {
  for (const env of [{}, { BACKEND_MAINTENANCE_TOKEN: 'a'.repeat(40) }]) {
    const { rpc, waitUntil } = record(env)

    expect(rpc).not.toHaveBeenCalled()
    expect(waitUntil).not.toHaveBeenCalled()
  }
})

test('沿用已配置的告警，独立启用数据库指标时也只在后台写一次', () => {
  for (const env of [
    { OPS_ALERT_WEBHOOK_URL: 'https://webhook.invalid' },
    { BACKEND_DB_METRICS: 'true' },
  ]) {
    const { rpc, waitUntil } = record(env)

    expect(rpc).toHaveBeenCalledExactlyOnceWith(
      'record_backend_operation',
      expect.objectContaining({ p_operation: 'read' }),
    )

    expect(waitUntil).toHaveBeenCalledOnce()
  }
})
