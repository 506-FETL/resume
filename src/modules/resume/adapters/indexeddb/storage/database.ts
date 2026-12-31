import type { OfflineResumeRecord } from '@/modules/resume/contracts/offline-record'
import type { DBSchema, IDBPDatabase } from 'idb'
import { openDB } from 'idb'

export interface ResumeDB extends DBSchema {
  resumes: {
    key: string // resume_id
    value: OfflineResumeRecord
    indexes: {
      created_at: string
      updated_at: string
      parent_resume_id: string
      derived_status: string
      display_name: string
      description: string
      option_metadata: string[]
    }
  }
}

export type { OfflineResumeRecord }

export const DB_NAME = 'offline-resumes'

// 兼容旧客户端自行递增过版本号的库，后续升级统一由这里管理。
export const DB_VERSION = 13

export const OPTION_KEY = [
  'resume_id',
  'display_name',
  'created_at',
  'updated_at',
]

export let dbInstance: IDBPDatabase<ResumeDB> | null = null

let opening: Promise<IDBPDatabase<ResumeDB>> | null = null

export function getDB(): Promise<IDBPDatabase<ResumeDB>> {
  if (dbInstance) return Promise.resolve(dbInstance)
  if (opening) return opening

  opening = openResumeDatabase().finally(() => {
    opening = null
  })

  return opening
}

async function openResumeDatabase(): Promise<IDBPDatabase<ResumeDB>> {
  const connection = await openDB<ResumeDB>(DB_NAME, DB_VERSION, {
    async upgrade(db, oldVersion, _newVersion, tx) {
      const store =
        oldVersion === 0
          ? db.createObjectStore('resumes', { keyPath: 'resume_id' })
          : tx.objectStore('resumes')

      for (const name of [
        'created_at',
        'updated_at',
        'parent_resume_id',
        'derived_status',
        'display_name',
        'description',
      ] as const) {
        if (!store.indexNames.contains(name)) store.createIndex(name, name)
      }

      if (!store.indexNames.contains('option_metadata'))
        store.createIndex('option_metadata', OPTION_KEY)
      if (oldVersion === 0) return

      // 旧版生成中断后没有任务会再接手这些副本。
      for (const row of await store
        .index('derived_status')
        .getAll('generating'))
        await store.put({ ...row, derived_status: 'failed' })
    },
  })

  dbInstance = connection

  // 当其他标签页升级数据库版本时，关闭当前连接以避免阻塞
  connection.onversionchange = () => {
    connection.close()

    if (dbInstance === connection) dbInstance = null
  }

  // 异常关闭时清除缓存引用，下次访问会重新打开
  connection.onclose = () => {
    if (dbInstance === connection) dbInstance = null
  }

  return connection
}
