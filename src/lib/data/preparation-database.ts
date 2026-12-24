import { openDB } from 'idb'

let connection: ReturnType<typeof openDB> | null = null

export const preparationDatabase = () => {
  connection ??= openDB('resume-preparation', 1, {
    upgrade(db) {
      db.createObjectStore('drafts')
      db.createObjectStore('records')
    },
  }).catch((error) => {
    connection = null

    throw error
  })

  return connection
}

export const preparationScope = (ownerId: string | null) =>
  ownerId ? `account:${ownerId}` : 'guest'
