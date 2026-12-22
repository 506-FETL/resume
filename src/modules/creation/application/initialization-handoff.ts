import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/snapshot'

interface CreatedResumeInitialization {
  ownerId: string
  resumeId: string
  updatedAt: string
  snapshot: Partial<PersistedResumeSnapshot>
}

let accountVersion = 0
let createdResume: CreatedResumeInitialization | undefined

let activeOwner: string | undefined

export function changeCreationAccount(owner: string | undefined) {
  if (activeOwner === owner) return

  activeOwner = owner
  accountVersion += 1
  createdResume = undefined
}

export function getCreationAccountVersion() {
  return accountVersion
}

export function rememberCreatedResumeInitialization(
  initialization: CreatedResumeInitialization,
  expectedAccountVersion: number,
) {
  if (
    accountVersion !== expectedAccountVersion ||
    activeOwner !== initialization.ownerId
  )
    return

  createdResume = initialization
}

export function takeCreatedResumeInitialization(
  resumeId: string,
  ownerId: string,
) {
  const initialization = createdResume

  // 只交接一次创建结果；初始化失败、切换目标或重新打开均走正常云端读取。
  createdResume = undefined

  if (
    initialization?.resumeId !== resumeId ||
    initialization.ownerId !== ownerId
  )
    return undefined

  return initialization
}
