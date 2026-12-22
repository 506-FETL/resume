import { loadComponent } from '@/lib/loading/load-component'
import { storeImportResult } from './import-result'
import { extractResumeFile } from '@/modules/import/adapters/extract'
import {
  organizeResumeText,
  type ImportStage,
} from '@/flows/experience/organize'
import {
  preparationScope,
  updatePreparation,
} from '@/modules/optimization/adapters/preparation/storage'
import useCurrentResumeStore from '@/store/resume/current'
import useUserStore from '@/store/user'
import type { Dispatch, SetStateAction } from 'react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import type { CreationEntry, OnResumeCreated } from '../../types'
import { useCreationDraftStore } from '../../store'
import { creationName, importedVisibility, importReady } from '../../utils'
import { openCreationEntry, prepareProfileDraft } from './profile'

const loadServices = loadComponent(
  () => import('./creation-services'),
  'creationServices',
  'creation-services',
)

export function useCreationFlow({
  open,
  entry,
  online,
  onCreated,
  onClose,
  creating,
  setCreating,
}: {
  open: boolean
  entry: CreationEntry
  online: boolean
  onCreated?: OnResumeCreated
  onClose: () => void
  creating: boolean
  setCreating: Dispatch<SetStateAction<boolean>>
}) {
  const userId = useUserStore((state) => state.currentUser?.id ?? null)
  const scope = preparationScope(userId)
  const navigate = useNavigate()
  const [routeParams] = useSearchParams()
  const routeJobId = routeParams.get('jobId')
  const [error, setError] = useState<string | null>(null)
  const [importStage, setImportStage] = useState<ImportStage | null>(null)
  const reading = importStage !== null
  const abortRef = useRef<AbortController | null>(null)
  const mountedRef = useRef(true)
  const sessionRef = useRef(0)

  useEffect(() => {
    mountedRef.current = true

    return () => {
      mountedRef.current = false
      abortRef.current?.abort()
    }
  }, [])

  useLayoutEffect(() => {
    sessionRef.current += 1
    abortRef.current?.abort()
    setImportStage(null)
    setCreating(false)
    setError(null)

    if (open) {
      // 模板和写入逻辑可与草稿恢复并行，输入区不必等它们就绪。
      loadServices().catch(() => {})

      const session = sessionRef.current
      const state = useCreationDraftStore.getState()

      state.setStep('choose')

      state.load(scope).then(() => {
        if (
          mountedRef.current &&
          sessionRef.current === session &&
          useCreationDraftStore.getState().scope === scope
        )
          openCreationEntry(entry)
      })
    }
  }, [open, entry, scope, setCreating])

  async function importSource(allowOnline: boolean, file?: File) {
    const state = useCreationDraftStore.getState()

    if (state.draft.creation || state.scope !== scope) return

    abortRef.current?.abort()

    const controller = new AbortController()
    const session = sessionRef.current
    const originalText = state.draft.sourceText

    abortRef.current = controller
    setImportStage(file ? 'reading' : 'organizing')
    setError(null)

    const isCurrent = () =>
      mountedRef.current &&
      !controller.signal.aborted &&
      abortRef.current === controller &&
      session === sessionRef.current &&
      useCreationDraftStore.getState().scope === scope &&
      (useUserStore.getState().currentUser?.id ?? null) === userId &&
      useCreationDraftStore.getState().draft.sourceText === originalText

    try {
      if (file?.name.toLowerCase().endsWith('.json')) {
        const { restoreBackup } =
          await import('@/modules/resume/adapters/indexeddb/storage/backup')

        if (!isCurrent()) return

        const item = await restoreBackup(file, controller.signal)

        if (!isCurrent()) return

        useCurrentResumeStore
          .getState()
          .setCurrentResume(item.resume_id, item.type)

        onClose()
        onCreated?.(item.resume_id, 'offline')
        navigate('/resume/editor')

        return
      }

      const source = file
        ? await extractResumeFile(file, controller.signal)
        : {
            text: originalText,
            sourceName: state.draft.sourceName || '粘贴内容',
          }

      if (!isCurrent()) return

      const result = await organizeResumeText(source.text, {
        signal: controller.signal,
        ownerId: userId,
        allowOnline: online && allowOnline,
        onStage: (stage) => {
          if (isCurrent()) setImportStage(stage)
        },
      })

      if (!isCurrent()) return

      storeImportResult(result, source, file)
      state.setStep('review')
    } catch (reason) {
      if (isCurrent())
        setError(
          reason instanceof Error
            ? reason.message
            : '导入未完成，可以换一个文件或粘贴文字。',
        )
    } finally {
      if (abortRef.current === controller && mountedRef.current)
        setImportStage(null)
    }
  }

  async function create() {
    if (creating) return

    const state = useCreationDraftStore.getState()
    const capturedOwner = userId
    const session = sessionRef.current
    const capturedJobId = routeJobId
    const previouslySubmitted = Boolean(state.draft.creation?.submitted)
    let submitted = previouslySubmitted

    if (state.scope !== scope) return

    const isCurrent = () =>
      mountedRef.current &&
      sessionRef.current === session &&
      useCreationDraftStore.getState().scope === scope &&
      (useUserStore.getState().currentUser?.id ?? null) === capturedOwner

    setCreating(true)
    setError(null)

    const services = await loadServices().then(
      (module) => module.default,
      () => null,
    )

    if (!isCurrent()) return

    if (!services) {
      setError('创建简历所需的文件未加载，请重试')
      setCreating(false)

      return
    }

    try {
      const selection =
        state.draft.creation?.selection ??
        state.draft.selectedTemplate ??
        (previouslySubmitted
          ? {
              ...(await services.getDefaultTemplateSelection()),
              name: '默认模板',
            }
          : null)

      if (!selection) throw new Error('请选择一个模板')

      const exampleSource =
        state.draft.contentSource === 'profile' ||
        state.draft.contentSource === 'template'

      const original =
        state.draft.contentSource === 'template' && !state.draft.creation
          ? (await services.resumeTemplateSource.getExample(selection.example))
              .content
          : state.draft.content

      if (!isCurrent()) return

      const content =
        original &&
        !exampleSource &&
        state.draft.contentSource !== 'blank' &&
        !state.draft.creation
          ? { ...original, visibility: importedVisibility(original) }
          : original

      if (!content) throw new Error('请先准备简历内容')
      if (
        !state.draft.creation &&
        !exampleSource &&
        state.draft.contentSource !== 'blank' &&
        !importReady(state.draft)
      )
        throw new Error('尚未识别到可填充的内容，请补充内容或重新导入')

      const creation = state.draft.creation ?? {
        operationId: crypto.randomUUID(),
        mode:
          state.draft.creationMode ??
          (online ? ('cloud' as const) : ('local' as const)),
        selection,
        displayName:
          state.draft.displayName.trim() || creationName(state.draft),
        description: state.draft.description.trim(),
      }

      state.patch({
        content,
        creation,
        selectedTemplate: selection,
      })

      const draft = useCreationDraftStore.getState().draft

      await state.persist()

      if (!isCurrent()) return

      const resumeId =
        creation.mode === 'local'
          ? `local-${creation.operationId}`
          : creation.operationId

      await updatePreparation(resumeId, capturedOwner, (record) => ({
        ...record,
        profile: draft.profile,
        sourceText: draft.sourceText,
        sourceName: draft.sourceName,
        unassignedText: draft.unassignedText,
      }))

      if (!isCurrent()) return

      state.patch({ creation: { ...creation, submitted: true } })
      await state.persist()

      if (!isCurrent()) return

      submitted = true

      const result = await services.useResumeCreationStore.getState().start({
        ...selection,
        ...creation,
        description: creation.description ?? '',
        content,
      })

      if (!isCurrent()) return

      if (exampleSource)
        await services.recordExample(result.resumeId, capturedOwner)

      if (!isCurrent()) return

      services.useResumeListStore.getState().addResume({
        resume_id: result.resumeId,
        display_name: result.displayName,
        description: result.description,
        type: result.type,
        created_at: result.createdAt,
        updated_at: result.updatedAt,
        isOffline: result.mode === 'local',
        templateBinding: result.templateBinding,
      })

      useCurrentResumeStore
        .getState()
        .setCurrentResume(result.resumeId, result.type)

      if (capturedJobId && result.mode !== 'local') {
        const context = await services.bindJobResume(
          capturedJobId,
          result.resumeId,
        )

        if (!isCurrent()) return

        services.useJobContextStore.getState().setContext(context)
      }

      await useCreationDraftStore.getState().discard()
      services.useResumeCreationStore.getState().reset()

      if (!isCurrent()) return

      onClose()

      onCreated?.(
        result.resumeId,
        result.mode === 'local' ? 'offline' : 'online',
      )

      navigate(
        capturedJobId
          ? services.jobContextUrl('/resume/editor', capturedJobId, {
              prepare: '1',
            })
          : '/resume/editor?prepare=1',
      )
    } catch (reason) {
      if (!isCurrent()) return

      const latest = useCreationDraftStore.getState()
      const prepared = services.useResumeCreationStore.getState().prepared

      if (
        !previouslySubmitted &&
        prepared?.operationId !== latest.draft.creation?.operationId
      )
        submitted = false

      if (!submitted) state.patch({ creation: undefined })

      setError(reason instanceof Error ? reason.message : '创建失败，请重试')
    } finally {
      if (isCurrent()) setCreating(false)
    }
  }

  return {
    scope,
    error,
    reading,
    importStage,
    creating,
    importSource,
    create,
    prepareProfile: prepareProfileDraft,
    clearError: () => setError(null),
    cancelRead: () => {
      setError(null)
      abortRef.current?.abort()
      setImportStage(null)
    },
  }
}
