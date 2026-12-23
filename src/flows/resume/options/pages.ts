import useUserStore from '@/store/user'
import { subscribeResumeReadChanges } from '@/modules/resume/application/read-events'
import { createOptionInvalidation } from '@/modules/library/application/option-pages'
import { createOptionPages } from '@/lib/data/option-pages'
import type {
  ResumeHistoryShareOption,
  ShareResumeOption,
} from '@/modules/resume/contracts/catalog-options'

export const resumeOptionPages = createOptionPages<ShareResumeOption>()

export const versionOptionPages = createOptionPages<ResumeHistoryShareOption>()

const invalidation = createOptionInvalidation(
  resumeOptionPages,
  versionOptionPages,
)

export const { clearOptionPages, invalidateVersionPages } = invalidation

// 分享和跟进共用一个候选页缓存。仅在首次加载选择器或分享状态时安装监听。
useUserStore.subscribe((current, previous) => {
  if (current.accountRevision !== previous.accountRevision) clearOptionPages()
})

subscribeResumeReadChanges(invalidation.invalidateResumeOptions)
