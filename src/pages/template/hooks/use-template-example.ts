import type { ExampleRef } from '@/modules/template/contracts/source'
import { useEffect } from 'react'
import { exampleKey } from '@/modules/template/contracts/catalog-keys'
import { useResumeTemplateStore } from '@/modules/template/store'

export function useTemplateExample(ref: ExampleRef) {
  const resource = useResumeTemplateStore(
    (state) => state.examples[exampleKey(ref)],
  )

  const load = useResumeTemplateStore((state) => state.loadExample)
  const { exampleId, version } = ref

  useEffect(() => {
    load({ exampleId, version })
  }, [load, exampleId, version])

  return { resource, retry: () => load(ref, true) }
}
