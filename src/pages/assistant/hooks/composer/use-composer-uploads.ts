import { upsertConversation } from '@/modules/assistant/application/conversation-history'
import { useEffect, useRef, useState } from 'react'
import { persistExperienceUpload } from '@/modules/experience/flows/upload/persist'
import { createConversation } from '@/modules/assistant/application/conversations-service'
import { useExperienceSourcesStore } from '@/modules/experience/store'
import { DEFAULT_CONVERSATION_TITLE } from '../../const'
import useAssistantStore from '@/modules/assistant/store'
import { writeLastConversationId } from '../../utils'

type UploadTarget = {
  id: string
  controller: AbortController
  request?: Promise<string>
}

type UploadTask = {
  operationId: string
  file: File
  status: 'queued' | 'uploading' | 'error'
  error?: string
}

export function useComposerUploads() {
  const [tasks, setTasks] = useState<UploadTask[]>([])
  const pendingRef = useRef<UploadTarget | null>(null)

  useEffect(() => {
    const cancel = () => {
      pendingRef.current?.controller.abort()
      pendingRef.current = null
      useAssistantStore.setState({ composerUploadCount: 0 })
    }

    const unsubscribe = useAssistantStore.subscribe((state, prior) => {
      const current = state.pendingConversationId ?? state.activeConversationId
      const previous = prior.pendingConversationId ?? prior.activeConversationId

      if (current !== previous && current !== pendingRef.current?.id) {
        cancel()
        setTasks([])
      }
    })

    return () => {
      unsubscribe()
      cancel()
    }
  }, [])

  useEffect(() => {
    useAssistantStore.setState({ composerUploadCount: tasks.length })
  }, [tasks.length])

  function ensureConversation() {
    const state = useAssistantStore.getState()

    const target: UploadTarget = (pendingRef.current ??= {
      id: state.activeConversationId ?? crypto.randomUUID(),
      controller: new AbortController(),
    })

    if (state.activeConversationId) return target

    const { signal } = target.controller

    target.request ??= createConversation(DEFAULT_CONVERSATION_TITLE, {
      id: target.id,
      signal,
    })
      .then((conversation) => {
        signal.throwIfAborted()
        upsertConversation(conversation)
        state.setActiveConversationId(conversation.id)
        writeLastConversationId(conversation.id)

        return conversation.id
      })
      .finally(() => {
        target.request = undefined
      })

    return target
  }

  const remove = (task: UploadTask) =>
    setTasks((list) =>
      list.filter((item) => item.operationId !== task.operationId),
    )

  async function run(task: UploadTask) {
    const target = ensureConversation()
    const { signal } = target.controller

    const update = (status: UploadTask['status'], error?: string) =>
      setTasks((list) =>
        list.map((item) =>
          item.operationId === task.operationId
            ? { ...item, status, error }
            : item,
        ),
      )

    try {
      if (target.request) {
        update('queued')
        await target.request
      }

      signal.throwIfAborted()
      update('uploading')

      const result = await persistExperienceUpload({
        operationId: task.operationId,
        target: 'create',
        conversationId: target.id,
        name: task.file.name.slice(0, 160),
        file: task.file,
        signal,
      })

      signal.throwIfAborted()
      useExperienceSourcesStore.getState().invalidate(result.source.id)

      useAssistantStore.getState().addComposerReferences([
        {
          type: 'reference',
          kind: 'experience',
          id: result.source.id,
          versionId: result.versionId,
          label: result.source.name,
        },
      ])

      remove(task)
    } catch (error) {
      if (!signal.aborted)
        update('error', error instanceof Error ? error.message : '文件保存失败')
    }
  }

  return {
    tasks,
    addFiles(files: File[]) {
      const added = files.map((file) => ({
        file,
        operationId: crypto.randomUUID(),
        status: 'queued' as const,
      }))

      setTasks((list) => [...list, ...added])
      added.forEach(run)
    },
    retry: run,
    remove,
  }
}
