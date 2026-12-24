import type { Page } from '@playwright/test'
import { existsSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export async function measure(page: Page, directory: string, baseURL: string) {
  const cdp = await page.context().newCDPSession(page)
  const scripts = new Map<string, string>()
  const pending = new Map<string, Promise<void>>()

  function collect({
    scriptId,
    url,
    hash,
  }: {
    scriptId: string
    url: string
    hash: string
  }) {
    if (!url.startsWith(baseURL + '/src/')) return

    const path = new URL(url).pathname

    if (!/\.(tsx?|mjs)$/.test(path) || new URL(url).searchParams.has('raw'))
      return

    const key = hash + '.js'
    const file = join(directory, key)

    scripts.set(scriptId, key)

    if (pending.has(key) || existsSync(file)) return

    const source = cdp
      .send('Debugger.getScriptSource', { scriptId })
      .then(({ scriptSource }) => writeFile(file, scriptSource))

    pending.set(key, source)
  }

  cdp.on('Debugger.scriptParsed', collect)

  await cdp.send('Profiler.enable')

  await cdp.send('Profiler.startPreciseCoverage', {
    callCount: true,
    detailed: true,
  })

  await cdp.send('Debugger.enable')
  await cdp.send('Debugger.setSkipAllPauses', { skip: true })

  return async () => {
    if (page.isClosed()) return []

    const { result } = await cdp.send('Profiler.takePreciseCoverage')

    // 快照之后解析的脚本不在本轮报告中，先结束收集，再等待读取完成。
    cdp.off('Debugger.scriptParsed', collect)
    await Promise.all(pending.values())
    await cdp.detach()

    return result.flatMap(({ scriptId, url, functions }) => {
      const source = scripts.get(scriptId)

      return source ? [{ source, path: new URL(url).pathname, functions }] : []
    })
  }
}
