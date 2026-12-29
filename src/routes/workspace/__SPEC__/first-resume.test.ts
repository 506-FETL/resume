// @vitest-environment jsdom
import { expect, test, vi } from 'vitest'
import { prepareFirstResume } from '../first-resume'
import library from '@/modules/resume/library/store'

vi.mock('@/modules/identity/store', async () => {
  const { createStore } = await import('zustand/vanilla')

  return { default: createStore(() => ({ authStatus: 'anonymous' })) }
})

vi.mock('@/modules/resume/library/store', async () => {
  const { createStore } = await import('zustand/vanilla')

  return {
    default: createStore(() => ({
      libraryItems: [],
      libraryAccountId: null,
      libraryError: null,
      libraryCountsError: null,
      libraryHasLoaded: false,
      libraryLoading: true,
      libraryCountsLoading: true,
      libraryTotal: null,
      librarySearchInput: '',
      libraryQuery: '',
      filterMode: 'all',
    })),
  }
})

test('先到的空页不能抢在统计与加载结束之前决定首屏', async () => {
  document.body.innerHTML =
    '<template id="first-resume"><h2>开始写第一份简历</h2></template><main></main>'

  const container = document.querySelector('main')!
  const opening = prepareFirstResume(container, '/resume')!

  try {
    await vi.dynamicImportSettled()
    library.setState({ libraryHasLoaded: true })
    library.setState({ libraryLoading: false })
    expect(container.textContent).toBe('')
    library.setState({ libraryTotal: 0, libraryCountsLoading: false })

    await vi.waitFor(() =>
      expect(container.textContent).toBe('开始写第一份简历'),
    )
  } finally {
    opening.takeOver()
    document.body.replaceChildren()
  }
})
