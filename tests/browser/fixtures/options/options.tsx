import QueryProvider from '@/lib/data/query-provider'
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  OptionPagination,
  OptionResults,
} from '@/modules/resume/flows/options/option-results'
import { invalidateVersionPages } from '@/modules/resume/flows/options/pages'
import VersionSelector from '@/modules/share/flows/components/version-selector'
import type { VersionDialogSelection } from '@/modules/share/flows/types'
import { updateResumeLibraryMeta } from '@/modules/resume/adapters/supabase/library-events'
import { readSessionUser as getCurrentUser } from '@/lib/transport/supabase/session'
import ResumeCommand from '@/pages/share/components/resume-option-command'
import { useTrackerOptions } from '@/pages/tracker/lib/use-tracker-options'
import useUserStore from '@/modules/identity/store'

// 求职跟进的正式弹层会锁住外部交互。把同一个 hook 的结果平铺，方便两边同时操作。
function Candidates({ resumeId }: { resumeId?: string }) {
  const tracker = useTrackerOptions(true, resumeId)
  const [selected, setSelected] = useState<string[]>([])

  const [version, setVersion] = useState<VersionDialogSelection>({
    kind: 'current',
  })

  return (
    <>
      <section aria-label='分享'>
        {resumeId ? (
          <VersionSelector
            value={version}
            resumeId={resumeId}
            onChange={setVersion}
          />
        ) : (
          <ResumeCommand
            open
            selected={selected}
            onSelect={(item) => setSelected([item.resume_id])}
          />
        )}
      </section>
      <section aria-label='求职跟进'>
        <input
          aria-label='跟进搜索'
          value={tracker.search}
          onChange={(event) => tracker.onSearch(event.target.value)}
        />
        <ul aria-busy={tracker.loading}>
          {tracker.items.map((item) => (
            <li key={item.value} data-value={item.value}>
              {item.label}
            </li>
          ))}
        </ul>
        <OptionResults result={tracker} label='候选' emptyMessage='暂无候选' />
        <OptionPagination result={tracker} />
      </section>
    </>
  )
}

const root = createRoot(document.getElementById('options')!)

async function loadAccount() {
  const user = await getCurrentUser()

  if (!user) throw new Error('缺少候选测试账户')

  useUserStore.getState().setCurrentUser(user)
}

const fixture = {
  show(resumeId?: string) {
    root.render(
      <QueryProvider>
        <Candidates key={resumeId} resumeId={resumeId} />
      </QueryProvider>,
    )
  },
  invalidateVersionPages,
  updateResumeLibraryMeta,
  loadAccount,
}

declare global {
  interface Window {
    optionCheck: typeof fixture
  }
}

loadAccount().then(() => {
  window.optionCheck = fixture
})
