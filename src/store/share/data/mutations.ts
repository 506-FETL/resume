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
import { addPending, mapShareLists, removePending } from './lists'
import type { ShareRequests } from './requests'
import { SHARE_PAGE_SIZE } from '@/modules/share/contracts/management'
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
      const previous = findShareById(state.pageShares, state.shares, shareId)

      if (!previous) {
        state.invalidateManagement()

        return
      }

      const record = update(previous)

      requests.remember(record)

      const now = Date.now()

      set(
        mapShareLists(state, now, (share) =>
          share.id === shareId ? update(share) : share,
        ),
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

        set((state) => ({
          shares: state.shares.filter((share) => share.id !== shareId),
          pageShares: state.pageShares.filter((share) => share.id !== shareId),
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

          const resumeId = get().openForResumeId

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

          const prepend = (shares: ResumeShareRecord[]) => [
            record,
            ...shares.filter((share) => share.id !== record.id),
          ]

          set((state) => ({
            shares:
              state.openForResumeId === resumeId
                ? prepend(state.shares)
                : state.shares,
            pageShares:
              state.managementOpen &&
              state.pageNumber === 1 &&
              matchesManagementPage(state, record, Date.now())
                ? prepend(state.pageShares).slice(0, SHARE_PAGE_SIZE)
                : state.pageShares,
          }))

          get().invalidateManagement()
        } catch (error) {
          scope.assertCurrent()

          if (
            error instanceof IncompleteShareCreation &&
            error.mayHaveChangedLinks
          ) {
            get().invalidateManagement()

            if (get().openForResumeId === resumeId)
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

            const resumeId = get().openForResumeId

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
