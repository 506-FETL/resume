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
    checkCloud: step('checkCloud'),
    updateLocal: step('updateLocal'),
    updateCloud: step('updateCloud'),
    removeLocal: step('removeLocal'),
    removeCloud: step('removeCloud'),
  }

  return { commands: createLibraryCommands(ports), ports, calls }
}

it('同名稿件也按目标走各自的数据源，本机先读存在性，云端修改只发一次请求', async () => {
  const { commands, ports, calls } = makeLibrary()
  const change = { display_name: '同名' }

  await commands.updateAccessibleResumeMeta('local-1', change)
  await commands.updateAccessibleResumeMeta('cloud', change)

  expect(calls).toEqual([
    'checkLocal local-1',
    'updateLocal local-1',
    'updateCloud cloud',
  ])

  expect(ports.updateLocal).toHaveBeenCalledWith('local-1', change)
  expect(ports.updateCloud).toHaveBeenCalledWith('cloud', change)
})

it('删除前要确认读取权限，权限失败时不删也不换用本机库', async () => {
  const { commands, ports, calls } = makeLibrary()

  ports.checkCloud.mockRejectedValueOnce(new Error('无权读取'))

  await expect(commands.deleteAccessibleResume('cloud')).rejects.toThrow(
    '无权读取',
  )

  expect(ports.checkCloud).toHaveBeenCalledWith('cloud')
  expect(ports.removeCloud).not.toHaveBeenCalled()
  expect(ports.removeLocal).not.toHaveBeenCalled()
  expect(calls).toEqual([])
  await commands.deleteAccessibleResume('cloud')
  await commands.deleteAccessibleResume('local-1')

  expect(calls).toEqual([
    'checkCloud cloud',
    'removeCloud cloud',
    'checkLocal local-1',
    'removeLocal local-1',
  ])
})
