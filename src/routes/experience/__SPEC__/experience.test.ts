// @vitest-environment jsdom
import { expect, test, vi } from 'vitest'
import { selectExperienceArchive } from '../prepare'
import useUserStore from '@/modules/identity/store'

test('慢分包返回前离开又后退，只订阅一次并在离开时释放', async () => {
  const url = window.location.href

  window.history.replaceState(null, '', '/experience')

  const stop = vi.fn()
  const subscribe = vi.spyOn(useUserStore, 'subscribe').mockReturnValue(stop)

  try {
    selectExperienceArchive('initial')
    selectExperienceArchive()
    selectExperienceArchive('initial')
    await vi.dynamicImportSettled()
    await vi.waitFor(() => expect(subscribe).toHaveBeenCalled())
  } finally {
    selectExperienceArchive()
    window.history.replaceState(null, '', url)
  }

  expect(subscribe).toHaveBeenCalledTimes(1)
  expect(stop).toHaveBeenCalledTimes(1)
})
