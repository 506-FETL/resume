import { FORM_DATA_KEYS, type FormDataMap } from '../contracts/fields'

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
