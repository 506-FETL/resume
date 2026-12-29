import type { ResumeLoadResult } from '@/modules/resume/store/helpers/sync-service'
import { CollaborationOperationError } from '@/modules/collaboration/contracts/errors'
import { DEFAULT_RESUME_APPEARANCE } from '@/modules/resume/contracts/schema/config/appearance'
import useResumeConfigStore from '@/modules/resume/store/config'
import useResumeStore from '@/modules/resume/store/form'

export function hydrateLoadedAppearance(
  result: ResumeLoadResult,
  options: { collaborationSource: boolean },
) {
  const { snapshot, hasPersistedAppearance, cloudAppearanceStatus, mode } =
    result

  const configStore = useResumeConfigStore.getState()

  if (
    options.collaborationSource ||
    mode !== 'online' ||
    hasPersistedAppearance ||
    cloudAppearanceStatus === 'error'
  ) {
    configStore.hydrateFromSnapshot(snapshot)

    return
  }

  const legacyConfig = configStore.readLegacyLocalConfig()
  const fallbackAppearance = legacyConfig ?? DEFAULT_RESUME_APPEARANCE

  configStore.replaceConfig(fallbackAppearance)
  useResumeStore.getState().updateAppearanceConfig(fallbackAppearance)
}

export function isOwnerMustHostError(error: unknown) {
  return (
    error instanceof CollaborationOperationError &&
    error.code === 'owner_must_host'
  )
}
