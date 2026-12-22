interface PageCache {
  clear: (target?: string) => void
}

export function createOptionInvalidation(
  resumeOptionPages: PageCache,
  versionOptionPages: PageCache,
) {
  function invalidateVersionPages(resumeId: string) {
    versionOptionPages.clear(resumeId)
  }

  function clearOptionPages() {
    resumeOptionPages.clear()
    versionOptionPages.clear()
  }

  function invalidateResumeOptions(id?: string) {
    resumeOptionPages.clear()
    versionOptionPages.clear(id)
  }

  return { invalidateVersionPages, clearOptionPages, invalidateResumeOptions }
}
