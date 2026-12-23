import { FORM_DATA_KEYS, type FormDataMap } from '../contracts/fields'
import { LEGACY_KEY_MAP } from '../contracts/schema/legacy-fields'
import { RESUME_FORM_DEFAULTS } from '../contracts/schema/normalize'

const legacyNames = new Map(
  Object.entries(LEGACY_KEY_MAP).map(([legacy, key]) => [key, legacy] as const),
)

export const FORM_FIELD_DEFAULTS = Object.fromEntries(
  FORM_DATA_KEYS.map((key) => [
    key,
    { default: RESUME_FORM_DEFAULTS[key], legacyKey: legacyNames.get(key) },
  ]),
) as {
  [K in keyof FormDataMap]: { default: FormDataMap[K]; legacyKey?: string }
}

export function readFormData(source: FormDataMap): FormDataMap {
  const result = {} as FormDataMap

  for (const key of FORM_DATA_KEYS) {
    setFormDataField(result, key, source[key])
  }

  return result
}

export function setFormDataField<K extends keyof FormDataMap>(
  target: FormDataMap,
  key: K,
  value: FormDataMap[K],
) {
  target[key] = value
}
