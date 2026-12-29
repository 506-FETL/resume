import type {
  ExampleRef,
  TemplateCatalogItem,
} from '@/modules/template/contracts/source'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { creationDestination } from '@/modules/resume/creation/contracts/creation'
import { preparationScope } from '@/lib/data/preparation-database'
import {
  exampleKey,
  templateKey,
} from '@/modules/template/contracts/catalog-keys'
import { useResumeTemplateStore } from '@/modules/template/store'
import useCurrentResumeStore from '@/modules/resume/store/current'
import useUserStore from '@/modules/identity/store'
import { useTemplatePageStore } from '../store'
import { useTemplateCreationDraftStore } from '../store/creation'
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
  const pendingRef = useRef(false)
  const mountedRef = useRef(true)
  const sessionRef = useRef(0)
  const template = catalogTemplateRef(item)
  const resourceKey = templateKey(template)

  const authStatus = useUserStore((state) => state.authStatus)
  const ownerId = useUserStore((state) => state.currentUser?.id ?? null)
  const accountRevision = useUserStore((state) => state.accountRevision)
  const previewOpen = useTemplatePageStore((state) => state.previewOpen)

  const details = useTemplatePageStore(
    (state) => state.previewStep === 'details',
  )

  const currentId = useCurrentResumeStore((state) => state.resumeId)
  const key = `${preparationScope(ownerId)}:${resourceKey}`

  const ready = useTemplateCreationDraftStore(
    (state) => state.key === key && state.ready && authStatus !== 'unknown',
  )

  const operation = useTemplateCreationDraftStore((state) =>
    ready ? state.draft.operation : undefined,
  )

  const progress = useTemplateCreationDraftStore((state) =>
    ready ? state.draft.progress : undefined,
  )

  const saveError = useTemplateCreationDraftStore((state) =>
    state.key === key ? state.saveError : null,
  )

  const example = useTemplatePageStore(
    (state) =>
      state.selectedExamples[item.templateId]?.example ?? item.defaultExample,
  )

  const selectedKey = exampleKey(operation?.example ?? example)

  const definitionReady = useResumeTemplateStore(
    (state) => state.definitions[resourceKey]?.status === 'ready',
  )

  const exampleReady = useResumeTemplateStore(
    (state) => state.examples[selectedKey]?.status === 'ready',
  )

  const mode = creationDestination({
    operation,
    cloudAvailable: Boolean(ownerId),
    currentResumeId: currentId,
  })

  useLayoutEffect(() => {
    sessionRef.current += 1
    pendingRef.current = false
    setLoading(false)
    setError(null)
  }, [key, previewOpen, authStatus, accountRevision])

  useLayoutEffect(() => {
    if (details && previewOpen && authStatus !== 'unknown')
      useTemplateCreationDraftStore.getState().load(key)
  }, [key, details, previewOpen, authStatus])

  useEffect(() => {
    mountedRef.current = true

    const invalidate = () => {
      sessionRef.current += 1
      pendingRef.current = false
      setLoading(false)
      setError(null)
    }

    const unsubscribeUser = useUserStore.subscribe((next, previous) => {
      if (
        next.accountRevision !== previous.accountRevision ||
        next.authStatus !== previous.authStatus
      )
        invalidate()
    })

    const unsubscribePage = useTemplatePageStore.subscribe((next, previous) => {
      if (
        next.previewOpen !== previous.previewOpen ||
        next.previewStep !== previous.previewStep ||
        next.previewTarget !== previous.previewTarget ||
        next.selectedTemplateId !== previous.selectedTemplateId ||
        next.selectedExamples !== previous.selectedExamples
      )
        invalidate()
    })

    return () => {
      mountedRef.current = false
      unsubscribeUser()
      unsubscribePage()
    }
  }, [])

  const isExampleReady = (example: ExampleRef) =>
    definitionReady && exampleReady && exampleKey(example) === selectedKey

  async function create(example: ExampleRef) {
    if (pendingRef.current || !ready || !details || !previewOpen) return

    const session = sessionRef.current

    const isCurrent = () => {
      const user = useUserStore.getState()
      const page = useTemplatePageStore.getState()

      return (
        mountedRef.current &&
        sessionRef.current === session &&
        user.accountRevision === accountRevision &&
        (user.currentUser?.id ?? null) === ownerId &&
        useTemplateCreationDraftStore.getState().key === key &&
        page.previewOpen &&
        page.previewStep === 'details' &&
        page.selectedTemplateId === item.templateId &&
        page.previewTarget?.currentVersion === item.currentVersion
      )
    }

    if (!isCurrent()) return

    pendingRef.current = true
    setLoading(true)
    setError(null)

    try {
      const submission = await import('../store/submit-creation').catch(
        () => null,
      )

      if (!isCurrent()) return
      if (!submission) throw new Error('暂时无法加载创建功能，请重试。')

      const outcome = await submission.saveTemplateResume(
        { template, example, mode },
        isCurrent,
      )

      if (!isCurrent() || outcome.status === 'cancelled') return
      if (outcome.status !== 'created') throw outcome.reason

      useTemplatePageStore.getState().setPreviewOpen(false)
      navigate('/resume/editor?prepare=1')
    } catch (reason) {
      if (isCurrent())
        setError(reason instanceof Error ? reason.message : '创建失败，请重试')
    } finally {
      if (isCurrent()) {
        pendingRef.current = false
        setLoading(false)
      }
    }
  }

  async function endOperation() {
    const state = useTemplateCreationDraftStore.getState()

    if (
      !operation ||
      pendingRef.current ||
      !state.ready ||
      state.key !== key ||
      state.draft.operation !== operation ||
      useUserStore.getState().accountRevision !== accountRevision
    )
      return

    const session = sessionRef.current

    pendingRef.current = true
    setLoading(true)
    setError(null)

    try {
      await state.setOperation(undefined)
    } catch {
      if (session === sessionRef.current) setError('无法结束本次创建，请重试。')
    } finally {
      if (session === sessionRef.current) {
        pendingRef.current = false
        setLoading(false)
      }
    }
  }

  return {
    operation,
    progress,
    endOperation,
    ready,
    locked: loading || Boolean(operation),
    loading,
    error: error ?? saveError,
    mode,
    isExampleReady,
    create,
  }
}
