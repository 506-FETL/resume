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
import type { ShareRequests } from './requests'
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
  (
    {
      currentOwner,
      invalidateVersionPages,
      loadCreation,
      loadOwnerActions,
      loadPublication,
    }: SharePorts,
    requests: ShareRequests,
  ): ShareSlice<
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

      requests.remember(record)

      const now = Date.now()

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

      const scope = requests.capture(currentOwner)

      set((state) => ({
        pendingShareIds: addPending(state.pendingShareIds, shareId),
      }))

      try {
        const actions = await loadOwnerActions()

        scope.assertCurrent()

        const saved = await changeShareLink(
          actions,
          scope,
          requests.journal,
          previous,
          command,
        )

        scope.assertCurrent()

        if (saved) {
          applyShareUpdate(shareId, () => saved)

          if (command.kind === 'archive' && get().archiveShareId === shareId)
            set({ archiveDialogOpen: false })

          return
        }

        requests.remember(previous, true)

        updateCurrentPage(scope.ownerId, get(), previous, 'delete')

        client.setQueryData<ResumeShareRecord[]>(
          dialogKey(scope.ownerId, previous.resume_id),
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
        scope.assertCurrent()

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
        if (requests.generation === scope.generation)
          set((state) => ({
            pendingShareIds: removePending(state.pendingShareIds, shareId),
          }))
      }
    }

    return {
      createRelease: async (resumeId, release, options) => {
        const scope = requests.capture(currentOwner)

        if (requests.creating.has(resumeId)) throw new Error('分享正在创建中')

        requests.creating.add(resumeId)

        try {
          const { createResumeShareRelease } = await loadCreation()

          scope.assertCurrent()

          const record = await createResumeShareRelease(
            resumeId,
            release,
            options,
            {
              ...scope,
              journal: requests.journal,
              invalidateVersions: () => invalidateVersionPages(resumeId),
            },
          )

          scope.assertCurrent(record.user_id)
          requests.remember(record)

          const state = get()

          if (getQuickResumeId() === resumeId)
            client.setQueryData<ResumeShareRecord[]>(
              dialogKey(scope.ownerId, resumeId),
              (rows) => [
                record,
                ...(rows ?? []).filter((row) => row.id !== record.id),
              ],
            )
          if (state.managementOpen)
            updateCurrentPage(scope.ownerId, state, record, 'create')

          get().invalidateManagement()
        } catch (error) {
          scope.assertCurrent()

          if (
            error instanceof IncompleteShareCreation &&
            error.mayHaveChangedLinks
          ) {
            get().invalidateManagement()

            if (getQuickResumeId() === resumeId)
              get().loadDialogShares(resumeId)
          }

          throw error
        } finally {
          if (requests.generation === scope.generation)
            requests.creating.delete(resumeId)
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

        const scope = requests.capture(currentOwner)

        set((state) => ({
          pendingShareIds: addPending(state.pendingShareIds, shareId),
        }))

        try {
          const { publishResumeShareRelease } = await loadPublication()

          scope.assertCurrent(share.user_id)

          const record = await publishResumeShareRelease(share, release, scope)

          scope.assertCurrent()

          applyShareUpdate(shareId, () => record)
        } catch (error) {
          scope.assertCurrent()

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
          if (requests.generation === scope.generation)
            set((state) => ({
              pendingShareIds: removePending(state.pendingShareIds, shareId),
            }))
        }
      },
    }
  }
