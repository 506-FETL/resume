import { expect, it, vi } from 'vitest'
import { createLibraryCommands } from '../commands'

function makeLibrary() {
  const calls: string[] = []

  const step = (name: string) =>
    vi.fn(async (id: string) => {
      calls.push(name + ' ' + id)
    })

  const ports = {
    isOffline: (id: string) => id.startsWith('local-'),
    checkLocal: step('checkLocal'),
    updateLocal: step('updateLocal'),
    updateCloud: step('updateCloud'),
  }

  return { commands: createLibraryCommands(ports), ports, calls }
}

it('同名稿件也按目标走各自的数据源，本机先读存在性，云端修改只发一次请求', async () => {
  const { commands, ports, calls } = makeLibrary()
  const original = { display_name: '旧名' }
  const change = { display_name: '同名' }

  await commands.updateAccessibleResumeMeta('local-1', change, original)
  await commands.updateAccessibleResumeMeta('cloud', change, original)

  expect(calls).toEqual([
    'checkLocal local-1',
    'updateLocal local-1',
    'updateCloud cloud',
  ])

  expect(ports.updateLocal).toHaveBeenCalledWith('local-1', change, original)
  expect(ports.updateCloud).toHaveBeenCalledWith('cloud', change, original)
})
