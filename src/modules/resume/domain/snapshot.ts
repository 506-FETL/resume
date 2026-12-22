import type {
  FormDataMap,
  PersistableResumeState,
  ResumeFormPayload,
} from '../contracts/fields'
import type {
  PersistedResumeSnapshot,
  ResumeAppearancePatch,
} from '@/modules/resume/contracts/snapshot'
import {
  DEFAULT_ORDER,
  DEFAULT_VISIBILITY,
  migrateOrder,
  migrateVisibility,
  normalizeResumeAppearance,
  normalizeResumeSection,
  normalizeResumeType,
  resolveResumeTemplateBinding,
} from '@/modules/resume/contracts/snapshot'
import { FORM_DATA_KEYS } from '../contracts/fields'
import { FORM_FIELD_DEFAULTS, readFormData, setFormDataField } from './fields'
import { sanitizeDeep } from './sanitize'

export function mapSnapshotToState(
  snapshot: PersistedResumeSnapshot,
): PersistableResumeState {
  return {
    ...readFormData(snapshot),
    order: snapshot.order,
    visibility: snapshot.visibility,
    type: snapshot.type,
    templateBinding: resolveResumeTemplateBinding(snapshot.templateBinding),
  }
}

export function hasPersistedAppearance(
  source: unknown,
): source is ResumeAppearancePatch {
  const record = source as Record<string, unknown> | null | undefined

  return (
    record != null &&
    (record.spacing !== undefined ||
      record.font !== undefined ||
      record.theme !== undefined)
  )
}

export function mergeSnapshotAppearance(
  snapshot: PersistedResumeSnapshot,
  source: ResumeAppearancePatch | null | undefined,
): PersistedResumeSnapshot {
  return {
    ...snapshot,
    ...normalizeResumeAppearance(source),
  }
}

export function mapSourceToPersistedSnapshot(
  doc: Partial<PersistedResumeSnapshot> | null | undefined,
): PersistedResumeSnapshot {
  const source = doc as
    | (Partial<PersistedResumeSnapshot> & Record<string, unknown>)
    | null
    | undefined

  const formData = {} as FormDataMap
  const type = normalizeResumeType(source?.type ?? 'default')

  const templateBinding = sanitizeDeep(
    source?.templateBinding === undefined
      ? source?.template_binding
      : source.templateBinding,
  )

  for (const key of FORM_DATA_KEYS) {
    const { legacyKey } = FORM_FIELD_DEFAULTS[key]

    const value = source?.[key] ?? (legacyKey ? source?.[legacyKey] : undefined)

    setFormDataField(
      formData,
      key,
      normalizeResumeSection(key, sanitizeDeep(value)),
    )
  }

  return {
    ...formData,
    order: migrateOrder(sanitizeDeep(source?.order ?? DEFAULT_ORDER)),
    visibility: migrateVisibility(
      sanitizeDeep(source?.visibility ?? DEFAULT_VISIBILITY),
    ),
    type,
    templateBinding: resolveResumeTemplateBinding(templateBinding),
    ...normalizeResumeAppearance(source),
  }
}

export function getFormPayload(
  state: PersistableResumeState,
): ResumeFormPayload {
  return {
    ...readFormData(state),
    order: state.order,
    visibility: state.visibility,
    type: state.type,
    templateBinding: resolveResumeTemplateBinding(state.templateBinding),
  }
}
