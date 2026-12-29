import { expect, it, vi } from 'vitest'
import { createLibraryCommands, deleteConfirmedResumes } from '../commands'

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

it('云端缺少删除影响或已切换账号时不删除，也不回退到本机库', async () => {
  const ports = {
    current: vi.fn(() => true),
    syncing: () => false,
    ownerId: 'user',
    removeLocal: vi.fn(),
    removeCloud: vi.fn(),
  }

  const cloud = { id: 'cloud', revision: 'r' }

  const impact = {
    revision: 'r',
    versions: 0,
    jobs: 0,
    comments: 0,
    shares: 0,
    dependent: false,
  }

  expect(await deleteConfirmedResumes([cloud], ports)).toEqual([
    { id: 'cloud', status: 'unavailable' },
  ])

  ports.current.mockReturnValue(false)
  await deleteConfirmedResumes([{ ...cloud, impact }], ports)
  expect(ports.removeCloud).not.toHaveBeenCalled()
  expect(ports.removeLocal).not.toHaveBeenCalled()

  ports.current.mockReturnValue(true)
  ports.removeCloud.mockRejectedValueOnce(new Error('回执丢失'))

  ports.removeLocal.mockResolvedValueOnce([
    { id: 'local-1', status: 'removed' },
  ])

  const local = { id: 'local-1', revision: 'r1' }

  const result = await deleteConfirmedResumes(
    [{ ...cloud, impact }, local],
    ports,
  )

  expect(ports.removeCloud).toHaveBeenCalledWith(
    'user',
    [{ ...cloud, impact }],
    ports.current,
  )

  expect(ports.removeLocal).toHaveBeenCalledWith([local], expect.any(Function))

  expect(result).toEqual([
    { id: 'cloud', status: 'unknown' },
    { id: 'local-1', status: 'removed' },
  ])

  await expect(deleteConfirmedResumes([local, local], ports)).rejects.toThrow(
    '重复删除',
  )

  expect(ports.removeLocal).toHaveBeenCalledTimes(1)
})
