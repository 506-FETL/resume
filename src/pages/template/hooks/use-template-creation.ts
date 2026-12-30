import type {
  ExampleRef,
  TemplateCatalogItem,
} from '@/modules/template/contracts/source'
import { useLayoutEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { creationDestination } from '@/modules/resume/creation/contracts/creation'
import {
  exampleKey,
  templateKey,
} from '@/modules/template/contracts/catalog-keys'
import { useQuery } from '@tanstack/react-query'
import { workspaceQueryClient } from '@/lib/data/query-client'
import { definitionQuery, exampleQuery } from '@/modules/template/store'
import useCurrentResumeStore from '@/modules/resume/store/current'
import useUserStore from '@/modules/identity/store'
import { useTemplatePageStore } from '../store'
import { catalogTemplateRef } from '@/modules/template/flows/catalog/utils'

export function useTemplateCreation(
  item: Pick<
    TemplateCatalogItem,
    'templateId' | 'currentVersion' | 'defaultExample'
  >,
) {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const sessionRef = useRef(0)
  const template = catalogTemplateRef(item)
  const resourceKey = templateKey(template)

  const authStatus = useUserStore((state) => state.authStatus)
  const ownerId = useUserStore((state) => state.currentUser?.id ?? null)
  const previewOpen = useTemplatePageStore((state) => state.previewOpen)

  const details = useTemplatePageStore(
    (state) => state.previewStep === 'details',
  )

  const currentId = useCurrentResumeStore((state) => state.resumeId)
  const ready = authStatus !== 'unknown'

  const [draft, setDraft] = useState({
    displayName: '示例简历',
    description: '',
  })

  const operationIdRef = useRef<string | null>(null)

  function patchDraft(patch: Partial<typeof draft>) {
    setDraft((before) => ({ ...before, ...patch }))
    operationIdRef.current = null
  }

  const example = useTemplatePageStore(
    (state) =>
      state.selectedExamples[item.templateId]?.example ?? item.defaultExample,
  )

  const selectedKey = exampleKey(example)

  const { data: definition } = useQuery(
    definitionQuery(template),
    workspaceQueryClient,
  )

  const { data: exampleData } = useQuery(
    exampleQuery(example),
    workspaceQueryClient,
  )

  const mode = creationDestination({
    cloudAvailable: Boolean(ownerId),
    currentResumeId: currentId,
  })

  useLayoutEffect(() => {
    setLoading(false)
    setError(null)

    operationIdRef.current = null

    if (!previewOpen) setDraft({ displayName: '示例简历', description: '' })

    return () => {
      sessionRef.current += 1
    }
  }, [resourceKey, selectedKey, previewOpen, ownerId])

  const isExampleReady = (example: ExampleRef) =>
    !!definition && !!exampleData && exampleKey(example) === selectedKey

  async function create(example: ExampleRef) {
    if (loading || !ready || !details || !previewOpen) return

    const session = sessionRef.current

    const isCurrent = () => sessionRef.current === session

    setLoading(true)
    setError(null)

    try {
      const { submitResume } = await import('@/modules/resume/creation/submit')

      if (!isCurrent()) return

      if (!definition || !exampleData || exampleKey(example) !== selectedKey)
        throw new Error('请等待模板加载完成')

      operationIdRef.current ??= crypto.randomUUID()

      const result = await submitResume({
        operation: {
          template,
          example,
          mode,
          displayName: draft.displayName.trim() || '示例简历',
          description: draft.description.trim(),
          operationId: operationIdRef.current,
        },
        preview: { definition, example: exampleData },
        exampleSource: true,
        isCurrent,
      })

      if (!result || !isCurrent()) return

      useTemplatePageStore.getState().setPreviewOpen(false)
      navigate('/resume/editor?prepare=1')
    } catch (reason) {
      if (isCurrent())
        setError(reason instanceof Error ? reason.message : '创建失败，请重试')
    } finally {
      if (isCurrent()) setLoading(false)
    }
  }

  return {
    ready,
    loading,
    error,
    mode,
    isExampleReady,
    create,
    draft,
    patchDraft,
  }
}
