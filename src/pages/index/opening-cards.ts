import useCurrentResumeStore from '@/modules/resume/store/current'
import useUserStore from '@/modules/identity/store'
import type { Resume } from './types'

export function latestResumes(cloud: Resume[], local: Resume[]) {
  return [...cloud, ...local]
    .sort(
      (a, b) =>
        Date.parse(b.updated_at || b.created_at) -
        Date.parse(a.updated_at || a.created_at),
    )
    .slice(0, 2)
}

// 只接管首帧已有的列表位置。React 挂载后移除该节点和按钮，不提前加载编辑器。
export function showOpeningCards(
  owner: string | null,
  cloud: Resume[],
  local: Resume[],
) {
  const opening = document.querySelector<HTMLElement>(
    '#workspace-opening article',
  )

  if (!opening) return

  const user = useUserStore.getState()

  const rows =
    owner && user.currentUser?.id === owner && user.authStatus !== 'unknown'
      ? latestResumes(cloud, local)
      : []

  opening.replaceChildren()

  if (!rows.length) {
    opening.setAttribute('aria-hidden', 'true')

    return
  }

  opening.removeAttribute('aria-hidden')

  for (const row of rows) {
    const name = row.display_name || '未命名简历'
    const button = document.createElement('button')

    button.type = 'button'
    button.setAttribute('aria-label', '编辑《' + name + '》')
    button.textContent = name
    button.onclick = () => {
      if (
        !button.isConnected ||
        useUserStore.getState().currentUser?.id !== owner
      )
        return

      useCurrentResumeStore.getState().setCurrentResume(row.resume_id, row.type)
      window.location.assign('/resume/editor')
    }

    opening.append(button)
  }
}
