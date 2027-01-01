// @vitest-environment jsdom
import { expect, test, vi } from 'vitest'
import { describeRoute } from '../../policy'
import { selectWorkspaceVisit } from '../../visit'

const read = vi.hoisted(() => vi.fn())

vi.mock('@/pages/experience/startup', () => ({ preloadExperience: read }))

test('确认登录后按链接预取指定资料，不读取访客或恢复会话的数据', async () => {
  const url = window.location.href

  try {
    const params = '?sourceId=file&versionId=v1'

    window.history.replaceState(null, '', '/experience' + params)

    const route = describeRoute('/experience', params, false)

    selectWorkspaceVisit(route)
    selectWorkspaceVisit(route, null)
    selectWorkspaceVisit({ ...route, authCallback: true }, 'owner')
    selectWorkspaceVisit(route, 'owner')
    await vi.dynamicImportSettled()

    expect(read).toHaveBeenCalledExactlyOnceWith(
      'owner',
      expect.objectContaining({ sourceId: 'file', versionId: 'v1' }),
    )
  } finally {
    window.history.replaceState(null, '', url)
  }
})
