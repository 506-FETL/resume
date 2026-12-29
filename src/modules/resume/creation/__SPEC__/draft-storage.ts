import { vi } from 'vitest'

const { load, save } = vi.hoisted(() => ({
  load: vi.fn<(scope: string) => Promise<unknown>>().mockResolvedValue(null),
  save: vi
    .fn<(scope: string, draft: unknown) => Promise<void>>()
    .mockResolvedValue(undefined),
}))

vi.mock('@/modules/resume/creation/adapters/drafts', async (original) => ({
  ...(await original<
    typeof import('@/modules/resume/creation/adapters/drafts')
  >()),
  openImportDraft: async (scope: string) => ({
    draft: await load(scope),
    save: (value: unknown) => save(scope, value),
  }),
}))

export { load, save }
