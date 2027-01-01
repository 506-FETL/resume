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
  loadImportDraft: load,
  saveImportDraft: save,
}))

export { load, save }
