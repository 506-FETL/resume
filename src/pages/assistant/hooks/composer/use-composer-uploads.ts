import { useCallback, useEffect, useRef, useState } from 'react'
import { persistExperienceUpload } from '@/modules/experience/flows/upload/persist'
import type { ExtractedExperienceFile } from '@/modules/experience/contracts/types'
import { createConversation } from '@/modules/assistant/application/conversations-service'
import { useExperienceSourcesStore } from '@/modules/experience/store'
import useUserStore from '@/modules/identity/store'
import { DEFAULT_CONVERSATION_TITLE } from '../../const'
import useAssistantStore from '@/modules/assistant/store'
import { attachUploadedFile } from '@/modules/assistant/store'
import { writeLastConversationId } from '../../utils'

type UploadConversation = {
  conversationId: string
  ownerId: string
  view: number
  persisted: boolean
  request?: Promise<void>
  controller?: AbortController
}

type UploadTask = {
  operationId: string
  file: File
  extracted?: ExtractedExperienceFile
  target: UploadConversation
  status: 'queued' | 'uploading' | 'error'
  error?: string
  controller: AbortController
}

export function useComposerUploads() {
  const [tasks, setTasks] = useState<UploadTask[]>([])
  const jobsRef = useRef(new Map<string, UploadTask>())
  const conversationsRef = useRef(new Map<string, UploadConversation>())
  const ownerId = useUserStore((state) => state.currentUser?.id)
  const view = useAssistantStore((state) => state.conversationViewVersion)

  const conversationId = useAssistantStore(
    (state) => state.activeConversationId,
  )

  const publish = useCallback(() => {
    const tasks = [...jobsRef.current.values()]

    setTasks(tasks)

    useAssistantStore.setState({
      composerUploadCount: tasks.filter(isCurrentUpload).length,
    })
  }, [])

  useEffect(() => {
    const unsubscribe = useAssistantStore.subscribe((state, previous) => {
      if (
        state.activeConversationId !== previous.activeConversationId ||
        state.conversationViewVersion !== previous.conversationViewVersion
      )
        publish()
    })

    publish()

    return unsubscribe
  }, [publish])

  useEffect(() => {
    publish()
  }, [ownerId, publish])

  useEffect(
    () => () => {
      for (const task of jobsRef.current.values()) task.controller.abort()

      for (const target of conversationsRef.current.values())
        target.controller?.abort()

      useAssistantStore.setState({ composerUploadCount: 0 })
    },
    [],
  )

  async function ensureConversation(target: UploadConversation) {
    if (target.persisted) return
    if (target.request && !target.controller?.signal.aborted)
      return target.request

    const controller = new AbortController()

    target.controller = controller

    const request = createConversation(DEFAULT_CONVERSATION_TITLE, {
      id: target.conversationId,
      ownerId: target.ownerId,
      signal: controller.signal,
    })
      .then((conversation) => {
        controller.signal.throwIfAborted()
        target.persisted = true

        const state = useAssistantStore.getState()

        state.upsertConversation(conversation)

        if (
          state.activeConversationId === null &&
          state.conversationViewVersion === target.view
        ) {
          state.setActiveConversationId(conversation.id)
          writeLastConversationId(conversation.id)
        }
      })
      .finally(() => {
        if (target.request === request) target.request = undefined
      })

    target.request = request

    return request
  }

  async function run(task: UploadTask) {
    task.status = task.target.persisted ? 'uploading' : 'queued'
    task.error = undefined
    task.controller = new AbortController()
    publish()

    const target = task.target

    try {
      await ensureConversation(target)
      task.controller.signal.throwIfAborted()

      task.status = 'uploading'
      publish()

      const result = await persistExperienceUpload({
        operationId: task.operationId,
        target: 'create',
        conversationId: target.conversationId,
        name: task.file.name.slice(0, 160),
        file: task.file,
        extracted: task.extracted,
        signal: task.controller.signal,
        onExtracted: (extracted) => {
          task.extracted = extracted
        },
      })

      jobsRef.current.delete(task.operationId)

      useExperienceSourcesStore.getState().invalidate(result.source.id)

      const reference = {
        type: 'reference' as const,
        kind: 'experience' as const,
        id: result.source.id,
        versionId: result.versionId,
        label: result.source.name,
      }

      if (isCurrentUpload(task))
        useAssistantStore.getState().addComposerReferences([reference])
      else attachUploadedFile(target.ownerId, target.conversationId, reference)
    } catch (error) {
      if (task.controller.signal.aborted) {
        jobsRef.current.delete(task.operationId)

        return
      }

      task.status = 'error'
      task.error = error instanceof Error ? error.message : '文件保存失败'
    } finally {
      publish()
    }
  }

  return {
    tasks: tasks.filter(
      (task) =>
        task.target.ownerId === ownerId &&
        (conversationId
          ? task.target.conversationId === conversationId
          : task.target.view === view),
    ),
    addFiles: (files: File[]) => {
      if (!files.length) return

      const state = useAssistantStore.getState()
      const ownerId = useUserStore.getState().currentUser?.id

      if (!ownerId) return

      const key = JSON.stringify([
        ownerId,
        state.activeConversationId ?? state.conversationViewVersion,
      ])

      let target = conversationsRef.current.get(key)

      if (!target) {
        target = {
          conversationId: state.activeConversationId ?? crypto.randomUUID(),
          ownerId,
          view: state.conversationViewVersion,
          persisted: Boolean(state.activeConversationId),
        }

        conversationsRef.current.set(key, target)
      }

      for (const file of files) {
        const task: UploadTask = {
          operationId: crypto.randomUUID(),
          file,
          target,
          status: 'queued',
          controller: new AbortController(),
        }

        jobsRef.current.set(task.operationId, task)
        run(task)
      }
    },
    retry: (task: UploadTask) => {
      if (
        jobsRef.current.get(task.operationId) !== task ||
        !isCurrentUpload(task)
      )
        return
      if (task.status !== 'error') return

      run(task)
    },
    remove: (task: UploadTask) => {
      task.controller.abort()
      jobsRef.current.delete(task.operationId)

      if (
        !task.target.persisted &&
        ![...jobsRef.current.values()].some((job) => job.target === task.target)
      )
        task.target.controller?.abort()

      publish()
    },
  }
}

function isCurrentUpload(task: UploadTask) {
  const state = useAssistantStore.getState()

  return (
    task.target.ownerId === useUserStore.getState().currentUser?.id &&
    (state.activeConversationId
      ? task.target.conversationId === state.activeConversationId
      : task.target.view === state.conversationViewVersion)
  )
}
