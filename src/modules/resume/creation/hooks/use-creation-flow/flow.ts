import { backgroundFailure } from '@/lib/diagnostics'
import { loadBackupFiles } from '@/modules/resume/library/adapters/local-documents'
import { loadComponent } from '@/lib/loading/load-component'
import { storeImportResult } from './import-result'
import { extractResumeFile } from '@/modules/import/adapters/extract/extract-file'
import {
  organizeResumeText,
  type ImportStage,
} from '@/modules/experience/flows/organize'
import { preparationScope } from '@/lib/data/preparation-database'
import useResumeListStore from '@/modules/resume/library/store'
import useCurrentResumeStore from '@/modules/resume/store/current'
import useUserStore from '@/modules/identity/store'
import type { Dispatch, SetStateAction } from 'react'
import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import type {
  CreationEntry,
  OnResumeCreated,
} from '@/modules/resume/creation/types'
import { useCreationDraftStore } from '@/modules/resume/creation/draft-store'
import { openCreationEntry, prepareProfileDraft } from './profile'

const loadServices = loadComponent(
  () => import('./creation-services'),
  'creationServices',
  'creation-services',
)

interface CreationTargetError {
  message: string
  label: string
  path: string
}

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
  const accountRevision = useUserStore((state) => state.accountRevision)
  const scope = preparationScope(userId)
  const navigate = useNavigate()
  const [routeParams] = useSearchParams()
  const routeJobId = routeParams.get('jobId') || null
  const [error, setError] = useState<string | CreationTargetError | null>(null)
  const [importStage, setImportStage] = useState<ImportStage | null>(null)
  const reading = importStage !== null
  const abortRef = useRef<AbortController | null>(null)
  const mountedRef = useRef(true)
  const sessionRef = useRef(0)

  useLayoutEffect(() => {
    mountedRef.current = true

    return () => {
      mountedRef.current = false
      abortRef.current?.abort()
    }
  }, [])

  const loadDraft = useCallback(async () => {
    if (!open || useUserStore.getState().accountRevision !== accountRevision)
      return

    const session = sessionRef.current
    const state = useCreationDraftStore.getState()

    state.setStep('choose')
    await state.load(scope)

    if (
      mountedRef.current &&
      sessionRef.current === session &&
      useUserStore.getState().accountRevision === accountRevision &&
      useCreationDraftStore.getState().scope === scope
    )
      openCreationEntry(entry)
  }, [open, entry, scope, accountRevision])

  useLayoutEffect(() => {
    sessionRef.current += 1
    abortRef.current?.abort()
    setImportStage(null)
    setCreating(false)
    setError(null)

    if (open) {
      // 模板和写入逻辑可与草稿恢复并行，输入区不必等它们就绪。
      loadServices().catch(backgroundFailure.script)
      loadDraft()
    }
  }, [open, loadDraft, setCreating, routeJobId])

  async function importSource(allowOnline: boolean, file?: File) {
    const state = useCreationDraftStore.getState()

    if (!state.ready || state.draft.creation || state.scope !== scope) return

    abortRef.current?.abort()

    const controller = new AbortController()
    const session = sessionRef.current
    const originalText = state.draft.sourceText

    abortRef.current = controller
    setImportStage(file ? 'reading' : 'organizing')
    setError(null)

    const sameAccount = () =>
      useUserStore.getState().accountRevision === accountRevision &&
      (useUserStore.getState().currentUser?.id ?? null) === userId

    const isCurrent = () =>
      mountedRef.current &&
      !controller.signal.aborted &&
      abortRef.current === controller &&
      session === sessionRef.current &&
      useCreationDraftStore.getState().scope === scope &&
      sameAccount() &&
      useCreationDraftStore.getState().draft.sourceText === originalText

    let restoreState: 'saved' | 'opened' | undefined

    try {
      if (file?.name.toLowerCase().endsWith('.json')) {
        const files = await loadBackupFiles().then(
          (module) => module.default,
          () => null,
        )

        if (!isCurrent()) return
        if (!files) throw new Error('备份还原功能加载失败，请重新选择文件。')

        const item = await files.restoreBackup(file, controller.signal, () => {
          restoreState = 'saved'
        })

        if (!isCurrent()) return

        useCurrentResumeStore
          .getState()
          .setCurrentResume(item.resume_id, item.type)

        onClose()
        onCreated?.(item.resume_id, 'offline')
        navigate('/resume/editor')
        restoreState = 'opened'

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
      if (!isCurrent()) return

      if (restoreState) {
        const { libraryQuery, librarySearchInput } =
          useResumeListStore.getState()

        setError(
          libraryQuery || librarySearchInput.trim()
            ? '副本已保存，暂时无法打开。请在简历库清空搜索，再查看“全部”。'
            : '副本已保存，暂时无法打开。请到简历库的“全部”中查看。',
        )

        return
      }

      setError(
        reason instanceof Error
          ? reason.message
          : '导入未完成，可以换一个文件或粘贴文字。',
      )
    } finally {
      // 关窗不能撤销已写入的副本。去编辑器时只清缓存，留在库中则立即刷新。
      if (restoreState && sameAccount())
        useResumeListStore
          .getState()
          .invalidateLibrary(
            restoreState === 'opened' ? 'on-next-visit' : undefined,
          )

      if (abortRef.current === controller && mountedRef.current)
        setImportStage(null)
    }
  }

  async function create() {
    if (creating) return

    const state = useCreationDraftStore.getState()
    const session = sessionRef.current

    if (!open || state.scope !== scope || !state.ready) return

    const isCurrent = () =>
      mountedRef.current &&
      sessionRef.current === session &&
      useCreationDraftStore.getState().scope === scope &&
      useUserStore.getState().accountRevision === accountRevision &&
      (useUserStore.getState().currentUser?.id ?? null) === userId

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
      const outcome = await services.submitDraft({
        online,
        ownerId: userId,
        jobId: routeJobId,
        isCurrent,
      })

      if (!isCurrent() || outcome.status === 'cancelled') return
      if (outcome.status === 'different-job') {
        setError({
          message: outcome.message,
          label: outcome.jobId ? '返回原岗位' : '前往简历库',
          path: outcome.jobId
            ? services.jobContextUrl('/resume', outcome.jobId)
            : '/resume',
        })

        return
      }
      if (outcome.status !== 'created') throw outcome.reason

      const { result } = outcome

      onClose()

      onCreated?.(
        result.resumeId,
        result.mode === 'local' ? 'offline' : 'online',
      )

      navigate(
        routeJobId && outcome.bound
          ? services.jobContextUrl('/resume/editor', routeJobId, {
              prepare: '1',
            })
          : '/resume/editor?prepare=1',
      )
    } catch (reason) {
      if (isCurrent())
        setError(reason instanceof Error ? reason.message : '创建失败，请重试')
    } finally {
      if (isCurrent()) setCreating(false)
    }
  }

  async function endOperation(operationId: string) {
    const state = useCreationDraftStore.getState()

    if (
      !open ||
      creating ||
      !state.ready ||
      state.scope !== scope ||
      state.draft.creation?.operationId !== operationId ||
      useUserStore.getState().accountRevision !== accountRevision
    )
      return

    const session = sessionRef.current

    setCreating(true)
    setError(null)

    try {
      await state.persist({ creation: undefined })
    } catch {
      if (session === sessionRef.current) setError('无法结束本次创建，请重试。')
    } finally {
      if (session === sessionRef.current) setCreating(false)
    }
  }

  return {
    scope,
    loadDraft,
    endOperation,
    error: typeof error === 'string' ? error : error?.message,
    recovery: typeof error === 'string' ? null : error,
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
