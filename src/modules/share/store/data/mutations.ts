import { getQuickResumeId } from '../quick-dialog'
import {
  IncompleteShareCreation,
  ShareChangeUnconfirmed,
  ShareSettingsConflict,
} from '@/modules/share/contracts/publication'
import { changeShareLink } from '@/modules/share/application/manage-link'
import type { LinkCommand } from '@/modules/share/domain/link'
import type {
  ResolvedResumeShareRelease,
  ResumeShareRecord,
} from '@/modules/share/contracts/share.types'
import type { ShareDataSlice, ShareSlice } from '../types'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { updateCurrentPage } from './management'
import { dialogKey } from './readers'
import type { SharePorts } from '../ports'

export const createShareMutations =
  ({
    currentOwner,
    invalidateVersionPages,
    loadCreation,
    loadOwnerActions,
    loadPublication,
  }: SharePorts): ShareSlice<
    Pick<
      ShareDataSlice,
      | 'createRelease'
      | 'setActive'
      | 'updateSettings'
      | 'publishRelease'
      | 'archive'
      | 'remove'
    >
  > =>
  (set, get) => {
    const creating = new Set<string>()

    async function change(
      previous: ResumeShareRecord,
      command:
        | LinkCommand
        | { kind: 'publish'; release: ResolvedResumeShareRelease },
    ) {
      const shareId = previous.id

      if (get().pendingShareIds.includes(shareId))
        throw new Error('操作正在进行中')

      const ownerId = currentOwner()

      if (!ownerId || ownerId !== previous.user_id)
        throw new Error('登录状态已变更，请重新加载')

      set((state) => ({
        pendingShareIds: [...state.pendingShareIds, shareId],
      }))

      try {
        const saved =
          command.kind === 'publish'
            ? await (
                await loadPublication()
              ).publishResumeShareRelease(previous, command.release)
            : await changeShareLink(await loadOwnerActions(), previous, command)

        const key = dialogKey(ownerId, previous.resume_id)

        client.cancelQueries({ queryKey: key })

        client.setQueryData<ResumeShareRecord[]>(key, (rows) =>
          rows?.flatMap((row) => (row.id !== shareId ? row : (saved ?? []))),
        )

        const state = get()

        updateCurrentPage(
          ownerId,
          state,
          saved ?? previous,
          saved ? 'update' : 'delete',
        )

        // 以写入结果立即更新可操作的链接。删行或有筛选时，重新取数补齐分页。
        state.invalidateManagement({
          cards: !saved || !!state.pageKeyword || state.statusFilter !== 'all',
        })

        if (saved) {
          if (command.kind === 'archive' && state.archiveShareId === shareId)
            set({ archiveDialogOpen: false })

          return
        }

        set((state) => ({
          settingsDialogOpen:
            state.settingsShareId === shareId
              ? false
              : state.settingsDialogOpen,
          archiveDialogOpen:
            state.archiveShareId === shareId ? false : state.archiveDialogOpen,
          deleteDialogOpen:
            state.deleteShareId === shareId ? false : state.deleteDialogOpen,
          versionDialogOpen:
            state.versionShareId === shareId ? false : state.versionDialogOpen,
        }))
      } catch (error) {
        if (
          error instanceof ShareChangeUnconfirmed ||
          error instanceof ShareSettingsConflict
        ) {
          get().invalidateManagement()

          const resumeId = getQuickResumeId()

          if (resumeId) get().loadDialogShares(resumeId)
        }

        throw error
      } finally {
        set((state) => ({
          pendingShareIds: state.pendingShareIds.filter((id) => id !== shareId),
        }))
      }
    }

    return {
      createRelease: async (resumeId, release, options) => {
        const ownerId = currentOwner()

        if (!ownerId) throw new Error('用户未登录')

        if (creating.has(resumeId)) throw new Error('分享正在创建中')

        creating.add(resumeId)

        try {
          const { createResumeShareRelease } = await loadCreation()

          const { replayed, ...record } = await createResumeShareRelease(
            resumeId,
            release,
            options,
            {
              ownerId,
              invalidateVersions: () => invalidateVersionPages(resumeId),
            },
          )

          const state = get()

          client.cancelQueries({ queryKey: dialogKey(ownerId, resumeId) })

          if (getQuickResumeId() === resumeId)
            client.setQueryData<ResumeShareRecord[]>(
              dialogKey(ownerId, resumeId),
              (rows) => [
                record,
                ...(rows ?? []).filter((row) => row.id !== record.id),
              ],
            )
          if (state.managementOpen)
            updateCurrentPage(ownerId, state, record, 'create')

          get().invalidateManagement()

          return replayed ? 'replayed' : 'created'
        } catch (error) {
          if (error instanceof IncompleteShareCreation) {
            get().invalidateManagement()

            if (getQuickResumeId() === resumeId)
              get().loadDialogShares(resumeId)
          }

          throw error
        } finally {
          creating.delete(resumeId)
        }
      },
      setActive: (share, active) =>
        change(share, { kind: 'set-active', active }),
      updateSettings: (share, settings) =>
        change(share, { kind: 'settings', settings }),
      archive: (share) => change(share, { kind: 'archive' }),
      remove: (share) => change(share, { kind: 'remove' }),
      publishRelease: (share, release) =>
        change(share, { kind: 'publish', release }),
    }
  }
