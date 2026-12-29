import useResumeListStore from '@/store/resume-library'
import useCurrentResumeStore from '@/store/resume/current'
import useResumeStore from '@/store/resume/form'

export function useResumeDisplayName() {
  const resumeId = useCurrentResumeStore((state) => state.resumeId)

  const cached = useResumeListStore((state) => {
    const page = state.libraryItems.find((item) => item.resume_id === resumeId)
    const all = state.resumes.find((item) => item.resume_id === resumeId)

    if (!page) return all
    if (
      all?.updated_at &&
      page.updated_at &&
      Date.parse(all.updated_at) > Date.parse(page.updated_at)
    )
      return all

    return page
  })

  const name = useResumeStore((state) => {
    if (
      state.currentResumeId !== resumeId ||
      (state.documentDisplayName == null && !state.documentUpdatedAt)
    )
      return cached?.display_name

    // 名称和修订来自同一次读取。只有列表能证明已更新时才替换文档标题。
    if (
      cached?.updated_at &&
      state.documentUpdatedAt &&
      Date.parse(cached.updated_at) > Date.parse(state.documentUpdatedAt)
    )
      return cached.display_name

    return state.documentDisplayName
  })

  return name?.trim() || '未命名简历'
}
