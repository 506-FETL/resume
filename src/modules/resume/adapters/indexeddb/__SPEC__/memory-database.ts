import {
  useUserStore,
  type SupabaseUser,
} from '@/modules/identity/store/account'
import { beforeEach, vi } from 'vitest'
import type { OfflineResumeRecord } from '../storage/database'

const storage = new Map<string, Map<string, unknown>>()

function table(store: string) {
  if (!storage.has(store)) storage.set(store, new Map())

  return storage.get(store)!
}

function entries(key: string) {
  const rows = Array.from(table('resumes').values()) as OfflineResumeRecord[]

  return rows
    .flatMap((row) => {
      const value = Reflect.get(row, key)

      return typeof value === 'string' && value
        ? [{ key: value, primaryKey: row.resume_id }]
        : []
    })
    .sort((a, b) => a.key.localeCompare(b.key))
}

function cursor(rows: ReturnType<typeof entries>, i = 0): object | null {
  if (!rows[i]) return null

  return {
    ...rows[i],
    continue: () => cursor(rows, i + 1),
    advance: (size: number) => cursor(rows, i + size),
  }
}

const keys = (store: string) => Array.from(table(store).keys()).sort()

function objectStore(store: string) {
  const data = table(store)

  return {
    add: async (value: OfflineResumeRecord) => {
      if (data.has(value.resume_id))
        throw new DOMException('已存在', 'ConstraintError')

      data.set(value.resume_id, structuredClone(value))
    },
    get: async (id: string) => structuredClone(data.get(id)),
    put: async (value: OfflineResumeRecord, id?: string) =>
      data.set(id ?? value.resume_id, structuredClone(value)),
    delete: async (id: string) => data.delete(id),
    count: async () => data.size,
    getAllKeys: async () => keys(store),
    openKeyCursor: () => cursor(entries('resume_id').reverse()),
    index: (name: string) => ({
      count: (id?: string) =>
        entries(name).filter((item) => !id || item.key === id).length,
      getAll: async (key: string) =>
        entries(name)
          .filter((entry) => entry.key === key)
          .map((entry) => structuredClone(data.get(entry.primaryKey))),
      getAllKeys: (match?: string) =>
        entries(name)
          .filter((item) => !match || item.key === match)
          .map((row) => row.primaryKey),
      openKeyCursor: (_range: unknown, dir: string) =>
        cursor(dir === 'prev' ? entries(name).reverse() : entries(name)),
    }),
  }
}

export const transaction = vi.fn((name: string) => ({
  store: objectStore(name),
  objectStore,
  abort: vi.fn(),
  done: Promise.resolve(),
}))

const put = async (store: string, value: OfflineResumeRecord, key?: string) =>
  objectStore(store).put(value, key)

const database = {
  transaction,
  get: async (store: string, key: string) => objectStore(store).get(key),
  getKey: async (store: string, key: string) =>
    table(store).has(key) ? key : undefined,
  add: async (store: string, value: OfflineResumeRecord, key?: string) => {
    if (table(store).has(key ?? value.resume_id))
      throw new DOMException('已存在', 'ConstraintError')

    return put(store, value, key)
  },
  put,
  delete: async (store: string, key: string) => objectStore(store).delete(key),
  clear: async (store: string) => table(store).clear(),
  count: vi.fn(async (store: string) => table(store).size),
  getAllKeysFromIndex: async () =>
    entries('created_at').map((row) => row.primaryKey),
}

const { upload, cloud, toast } = vi.hoisted(() => ({
  upload: vi.fn(),
  cloud: {
    getResumeSummaries: vi.fn(),
    getResumeById: vi.fn(),
    updateResumeLibraryMeta: vi.fn(),
  },
  toast: {
    loading: vi.fn(() => 'sync'),
    success: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
  },
}))

vi.mock('sonner', () => ({ toast }))
vi.mock('idb', () => ({ openDB: async () => database }))

vi.mock('../storage/database', () => ({
  getDB: async () => database,
  OPTION_KEY: ['resume_id', 'display_name', 'created_at', 'updated_at'],
}))

vi.mock('@/modules/resume/adapters/supabase/form', () => ({
  uploadOfflineResumeToCloud: upload,
}))

vi.mock('@/modules/resume/adapters/supabase/catalog/summaries', () => ({
  getResumeSummaries: cloud.getResumeSummaries,
}))

vi.mock('@/modules/resume/adapters/supabase/get-by-id', () => ({
  readCloudResume: cloud.getResumeById,
  readProjection: cloud.getResumeById,
  readCloudResumeMetadata: cloud.getResumeById,
  readCloudVariantMetadata: cloud.getResumeById,
  readCloudResumeSection: cloud.getResumeById,
}))

vi.mock('@/modules/resume/adapters/supabase/library-events', () => ({
  updateResumeLibraryMeta: cloud.updateResumeLibraryMeta,
}))

vi.mock('@/modules/template/application/default-selection', () => ({
  resolveDefaultTemplateBinding: async () => binding,
}))

export const binding = {
  source: 'official' as const,
  templateId: 'basic',
  templateVersion: 3,
}

export function seed(id: string, changes: Partial<OfflineResumeRecord> = {}) {
  const row: OfflineResumeRecord = {
    resume_id: id,
    display_name: id,
    created_at: '2026-01-01',
    updated_at: '2026-02-01',
    type: 'default',
    data: {},
    ...changes,
  }

  table('resumes').set(id, row)
}

beforeEach(() => {
  storage.clear()
  vi.clearAllMocks()
  vi.stubGlobal('IDBKeyRange', { lowerBound: () => undefined })

  vi.stubGlobal('indexedDB', {
    cmp: (a: string, b: string) => a.localeCompare(b),
  })

  setUser('u')
  cloud.getResumeSummaries.mockResolvedValue([{ resume_id: 'cloud' }])

  upload.mockImplementation(async (_data, _info, _type, options) => ({
    resume_id: options.resumeId,
  }))

  vi.spyOn(console, 'error').mockImplementation(() => {})
})

export function setUser(id: string | null) {
  useUserStore.getState().setCurrentUser(id ? ({ id } as SupabaseUser) : null)
}

export { database, upload, cloud, toast }
