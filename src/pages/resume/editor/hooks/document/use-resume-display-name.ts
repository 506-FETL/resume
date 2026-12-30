import useUserStore from '@/modules/identity/store'
import { cachedResume } from '@/modules/resume/library/store/library/queries'
import useCurrentResumeStore from '@/modules/resume/store/current'
import useResumeStore from '@/modules/resume/store/form'

export function useResumeDisplayName() {
  const resumeId = useCurrentResumeStore((state) => state.resumeId)

  const owner = useUserStore((s) => s.currentUser?.id ?? null)
  const cached = resumeId ? cachedResume(owner, resumeId) : undefined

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
