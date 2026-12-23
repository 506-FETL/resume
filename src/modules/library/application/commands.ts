import type { ResumeMetaPatch } from './access'

interface WritePorts {
  isOffline: (id: string) => boolean
  checkLocal: (id: string) => Promise<unknown>
  checkCloud: (id: string) => Promise<unknown>
  updateLocal: (
    id: string,
    patch: ResumeMetaPatch,
    original: ResumeMetaPatch,
  ) => Promise<unknown>
  updateCloud: (
    id: string,
    patch: ResumeMetaPatch,
    original: ResumeMetaPatch,
  ) => Promise<unknown>
  removeLocal: (id: string) => Promise<unknown>
  removeCloud: (id: string) => Promise<unknown>
}

export function createLibraryCommands(ports: WritePorts) {
  return {
    async updateAccessibleResumeMeta(
      id: string,
      patch: ResumeMetaPatch,
      original: ResumeMetaPatch,
    ) {
      if (ports.isOffline(id)) {
        await ports.checkLocal(id)
        await ports.updateLocal(id, patch, original)

        return
      }

      await ports.updateCloud(id, patch, original)
    },
    async deleteAccessibleResume(id: string) {
      if (ports.isOffline(id)) {
        await ports.checkLocal(id)
        await ports.removeLocal(id)

        return
      }

      await ports.checkCloud(id)
      await ports.removeCloud(id)
    },
  }
}
