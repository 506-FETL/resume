import type { ResumeMetaPatch } from './access'

interface WritePorts {
  isOffline: (id: string) => boolean
  checkLocal: (id: string) => Promise<unknown>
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
  }
}
