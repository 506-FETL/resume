import {
  IncompleteShareCreation,
  SharePasswordRequired,
} from '@/modules/share/contracts/publication'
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

function assertShareGeneration(requests: ShareRequests, generation: number) {
  if (generation !== requests.generation)
    throw new Error('登录状态已变更，请重新加载')
}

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
            error.phase !== 'frozen'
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
      setActive: async (shareId, isActive) => {
        if (get().pendingShareIds.includes(shareId))
          throw new Error('操作正在进行中')

        const generation = requests.generation

        set((state) => ({
          pendingShareIds: addPending(state.pendingShareIds, shareId),
        }))

        try {
          const { setResumeShareActive } = await loadOwnerActions()

          assertShareGeneration(requests, generation)

          const record = findShareById(get().pageShares, get().shares, shareId)

          const protectedLink =
            isActive && requests.journal.needsPassword(shareId, record?.token)

          if (protectedLink && !record?.has_password)
            throw new SharePasswordRequired()

          const saved = protectedLink
            ? await setResumeShareActive(shareId, true, true)
            : await setResumeShareActive(shareId, isActive)

          if (protectedLink) {
            if (!saved.has_password) throw new SharePasswordRequired()

            assertShareGeneration(requests, generation)
            requests.journal.releasePasswordLock(record!.token)
          }

          assertShareGeneration(requests, generation)
          applyShareUpdate(shareId, (share) => ({ ...share, ...saved }))
        } finally {
          if (requests.generation === generation)
            set((state) => ({
              pendingShareIds: removePending(state.pendingShareIds, shareId),
            }))
        }
      },
      updateSettings: async (shareId, settings) => {
        if (get().pendingShareIds.includes(shareId))
          throw new Error('操作正在进行中')

        const generation = requests.generation

        set((state) => ({
          pendingShareIds: addPending(state.pendingShareIds, shareId),
        }))

        try {
          const { updateResumeShareSettings } = await loadOwnerActions()

          assertShareGeneration(requests, generation)

          const record = findShareById(get().pageShares, get().shares, shareId)

          if (
            record &&
            settings.password &&
            requests.journal.needsPassword(shareId, record.token)
          ) {
            const { assertCurrent } = requests.capture(currentOwner)

            await updateResumeShareSettings(
              shareId,
              settings,
              assertCurrent,
              true,
            )

            assertCurrent()
            requests.journal.releasePasswordLock(record.token)
          } else {
            await updateResumeShareSettings(shareId, settings)
          }

          assertShareGeneration(requests, generation)

          applyShareUpdate(shareId, (share) => ({
            ...share,
            label: settings.label,
            expires_at: settings.expiresAt,
            has_password:
              settings.password === undefined
                ? share.has_password
                : Boolean(settings.password),
            allowComments: settings.allowComments,
            showPhone: settings.showPhone ?? share.showPhone,
            showEmail: settings.showEmail ?? share.showEmail,
          }))
        } finally {
          if (requests.generation === generation) {
            set((state) => ({
              pendingShareIds: removePending(state.pendingShareIds, shareId),
            }))
          }
        }
      },
      publishRelease: async (shareId, release) => {
        if (get().pendingShareIds.includes(shareId))
          throw new Error('操作正在进行中')

        const scope = requests.capture(currentOwner)

        set((state) => ({
          pendingShareIds: addPending(state.pendingShareIds, shareId),
        }))

        try {
          const { publishResumeShareRelease } = await loadPublication()

          scope.assertCurrent()

          const record = await publishResumeShareRelease(
            shareId,
            release,
            scope,
          )

          scope.assertCurrent()

          applyShareUpdate(shareId, () => record)
        } finally {
          if (requests.generation === scope.generation)
            set((state) => ({
              pendingShareIds: removePending(state.pendingShareIds, shareId),
            }))
        }
      },
      archive: async (shareId) => {
        if (get().pendingShareIds.includes(shareId))
          throw new Error('操作正在进行中')

        const generation = requests.generation

        set((state) => ({
          pendingShareIds: addPending(state.pendingShareIds, shareId),
        }))

        try {
          const { archiveResumeShare } = await loadOwnerActions()

          assertShareGeneration(requests, generation)
          await archiveResumeShare(shareId)

          const now = Date.now()
          const archivedAt = new Date(now).toISOString()

          assertShareGeneration(requests, generation)

          const previous = findShareById(
            get().pageShares,
            get().shares,
            shareId,
          )

          if (previous)
            requests.remember({ ...previous, archivedAt, is_active: false })

          set((state) => ({
            ...mapShareLists(state, now, (share) =>
              share.id === shareId
                ? { ...share, archivedAt, is_active: false }
                : share,
            ),
            archiveDialogOpen:
              state.archiveShareId === shareId
                ? false
                : state.archiveDialogOpen,
          }))

          get().invalidateManagement()
        } finally {
          if (requests.generation === generation)
            set((state) => ({
              pendingShareIds: removePending(state.pendingShareIds, shareId),
            }))
        }
      },
      remove: async (shareId) => {
        if (get().pendingShareIds.includes(shareId))
          throw new Error('操作正在进行中')

        const generation = requests.generation

        set((state) => ({
          pendingShareIds: addPending(state.pendingShareIds, shareId),
        }))

        try {
          const { deleteResumeShare } = await loadOwnerActions()

          assertShareGeneration(requests, generation)
          await deleteResumeShare(shareId)

          assertShareGeneration(requests, generation)

          const previous = findShareById(
            get().pageShares,
            get().shares,
            shareId,
          )

          if (previous) {
            requests.journal.removed(previous.token)
            requests.remember(previous, true)
          }

          set((state) => ({
            shares: state.shares.filter((share) => share.id !== shareId),
            pageShares: state.pageShares.filter(
              (share) => share.id !== shareId,
            ),
            settingsDialogOpen:
              state.settingsShareId === shareId
                ? false
                : state.settingsDialogOpen,
            archiveDialogOpen:
              state.archiveShareId === shareId
                ? false
                : state.archiveDialogOpen,
            deleteDialogOpen:
              state.deleteShareId === shareId ? false : state.deleteDialogOpen,
            versionDialogOpen:
              state.versionShareId === shareId
                ? false
                : state.versionDialogOpen,
          }))

          get().invalidateManagement()
        } finally {
          if (requests.generation === generation)
            set((state) => ({
              pendingShareIds: removePending(state.pendingShareIds, shareId),
            }))
        }
      },
    }
  }
