import { vi } from 'vitest'

const io = vi.hoisted(() => ({
  subscribe: vi.fn(),
  unsubscribe: vi.fn(),
  parse: vi.fn(),
  rewrite: vi.fn(),
  localDerivation: vi.fn(),
  cloudDerivation: vi.fn(),
  localParent: vi.fn(),
  cloudParent: vi.fn(),
  cloudClone: vi.fn(),
  localClone: vi.fn(),
  cloudApply: vi.fn(),
  localApply: vi.fn(),
  cloudFail: vi.fn(),
  localFail: vi.fn(),
  cloudDelete: vi.fn(),
  localDelete: vi.fn(),
  reserve: vi.fn(),
  complete: vi.fn(),
  update: vi.fn(),
}))

vi.mock('@/store/user', () => ({
  default: {
    getState: () => ({ currentUser: { id: 'owner' } }),
    subscribe: io.subscribe,
  },
}))

vi.mock('@/flows/model/structured', () => ({
  parseLlmJsonObject: JSON.parse,
  runJdVariantParse: io.parse,
  runJdVariantRewrite: io.rewrite,
}))

vi.mock('@/composition/resume/drafts/local-lineage', () => ({
  assertOfflineDerivation: io.localDerivation,
}))

vi.mock('@/composition/resume/offline/local-documents', () => ({
  getOfflineResumeById: io.localParent,
}))

vi.mock('@/composition/resume/drafts/local-drafts', () => ({
  cloneOfflineResumeAsDraft: io.localClone,
  applyOfflineVariantChanges: io.localApply,
  markOfflineVariantFailed: io.localFail,
  deleteOfflineDraftVariant: io.localDelete,
}))

vi.mock('@/composition/resume/drafts/cloud-lineage', () => ({
  assertCloudDerivation: io.cloudDerivation,
}))

vi.mock('@/composition/resume/drafts/cloud-drafts', () => ({
  readCloudVariantParent: io.cloudParent,
  cloneResumeAsDraft: io.cloudClone,
  applyVariantChanges: io.cloudApply,
  markVariantFailed: io.cloudFail,
  deleteDraftVariant: io.cloudDelete,
}))

vi.mock('@/modules/optimization/adapters/preparation/storage', () => ({
  reserveDerivedPreparationId: io.reserve,
  completeDerivedPreparation: io.complete,
  updatePreparation: io.update,
  loadPreparation: async () => ({
    evidence: [{ id: 'source' }],
    resolutions: {},
  }),
}))

export { io }

export const keywords = ['前端', '交互', '性能']

export const args = {
  parentResumeId: 'parent',
  jdText:
    '负责前端交互与性能优化，熟悉浏览器渲染机制和工程化流程，有移动端开发经验。',
}

export const local = {
  ...args,
  parentResumeId: 'local-parent',
  reuseKeywords: keywords,
}

export const changes = keywords.map((keyword, index) => ({
  section: 'work_experience',
  itemId: 'job-' + index,
  fieldPath: 'description',
  before: '负责开发项目' + index,
  after: '负责' + keyword + '开发' + index,
  matchedKeywords: [keyword],
  reason: '突出职责',
}))

export const snapshot = (field: 'before' | 'after') => ({
  work_experience: {
    items: changes.map((c) => ({ entryId: c.itemId, workInfo: c[field] })),
  },
})
