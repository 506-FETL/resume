import { getQuickResumeId } from '../quick-dialog'
import {
  IncompleteShareCreation,
  SharePasswordRequired,
  ShareChangeUnconfirmed,
  ShareSettingsConflict,
} from '@/modules/share/contracts/publication'
import { changeShareLink } from '@/modules/share/application/manage-link'
import type { LinkCommand } from '@/modules/share/domain/link'
import type { ResumeShareRecord } from '@/modules/share/contracts/share.types'
import type { ShareDataSlice, ShareSlice } from '../types'
import { addPending, removePending } from './lists'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { getCurrentPage, updateCurrentPage } from './management'
import { dialogKey, getDialogRows } from './readers'
import type { SharePorts } from '../ports'
import {
  deriveShareStatus,
  findShareById,
  matchesManagementPage,
} from '@/modules/share/domain/status'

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
    const pendingCreations = new Map<string, string>()

    function applyShareUpdate(
      shareId: string,
      update: (share: ResumeShareRecord) => ResumeShareRecord,
    ) {
      const state = get()
      const owner = currentOwner()

      if (!owner) return

      const previous = findShareById(
        getCurrentPage(owner, state)?.shares ?? [],
        getDialogRows(owner, getQuickResumeId()),
        shareId,
      )

      if (!previous) {
        state.invalidateManagement()

        return
      }

      const record = update(previous)

      const now = Date.now()

      client.cancelQueries({ queryKey: dialogKey(owner, record.resume_id) })
      updateCurrentPage(owner, state, record, 'update')

      client.setQueryData<ResumeShareRecord[]>(
        dialogKey(owner, record.resume_id),
        (rows) => rows?.map((row) => (row.id === shareId ? record : row)),
      )

      const cards =
        matchesManagementPage(state, previous, now) !==
        matchesManagementPage(state, record, now)

      const stats =
        cards ||
        matchesManagementPage(state, previous, now, 'all') !==
          matchesManagementPage(state, record, now, 'all') ||
        deriveShareStatus(previous, now) !== deriveShareStatus(record, now) ||
        previous.expires_at !== record.expires_at ||
        previous.view_count !== record.view_count

      get().invalidateManagement({ cards, stats })
    }

    async function change(previous: ResumeShareRecord, command: LinkCommand) {
      const shareId = previous.id

      if (get().pendingShareIds.includes(shareId))
        throw new Error('操作正在进行中')

      const ownerId = currentOwner()

      if (!ownerId || ownerId !== previous.user_id)
        throw new Error('登录状态已变更，请重新加载')

      set((state) => ({
        pendingShareIds: addPending(state.pendingShareIds, shareId),
      }))

      try {
        const actions = await loadOwnerActions()

        const saved = await changeShareLink(actions, previous, command)

        if (saved) {
          applyShareUpdate(shareId, () => saved)

          if (command.kind === 'archive' && get().archiveShareId === shareId)
            set({ archiveDialogOpen: false })

          return
        }

        client.cancelQueries({
          queryKey: dialogKey(ownerId, previous.resume_id),
        })

        updateCurrentPage(ownerId, get(), previous, 'delete')

        client.setQueryData<ResumeShareRecord[]>(
          dialogKey(ownerId, previous.resume_id),
          (rows) => rows?.filter((row) => row.id !== shareId),
        )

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

        get().invalidateManagement()
      } catch (error) {
        if (
          error instanceof ShareChangeUnconfirmed ||
          error instanceof ShareSettingsConflict ||
          (command.kind === 'set-active' &&
            error instanceof SharePasswordRequired)
        ) {
          get().invalidateManagement()

          const resumeId = getQuickResumeId()

          if (resumeId) get().loadDialogShares(resumeId)
        }

        throw error
      } finally {
        set((state) => ({
          pendingShareIds: removePending(state.pendingShareIds, shareId),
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
              pendingCreations,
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
      publishRelease: async (share, release) => {
        const shareId = share.id

        if (get().pendingShareIds.includes(shareId))
          throw new Error('操作正在进行中')

        if (currentOwner() !== share.user_id)
          throw new Error('登录状态已变更，请重新加载')

        set((state) => ({
          pendingShareIds: addPending(state.pendingShareIds, shareId),
        }))

        try {
          const { publishResumeShareRelease } = await loadPublication()

          const record = await publishResumeShareRelease(share, release)

          applyShareUpdate(shareId, () => record)
        } catch (error) {
          if (
            error instanceof ShareSettingsConflict ||
            error instanceof ShareChangeUnconfirmed
          ) {
            get().invalidateManagement()

            const resumeId = getQuickResumeId()

            if (resumeId) get().loadDialogShares(resumeId)
          }

          throw error
        } finally {
          set((state) => ({
            pendingShareIds: removePending(state.pendingShareIds, shareId),
          }))
        }
      },
    }
  }
