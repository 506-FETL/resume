import { installTemplateDefaults } from '@/flows/resume/template-defaults'
import { afterEach } from 'vitest'

installTemplateDefaults()

if (typeof window !== 'undefined') {
  await import('@testing-library/jest-dom/vitest')

  const { cleanup } = await import('@testing-library/react')

  afterEach(cleanup)

  window.matchMedia ??= (media: string) => ({
    media,
    matches: false,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => true,
  })
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  Element.prototype.scrollIntoView ??= () => {}
}
