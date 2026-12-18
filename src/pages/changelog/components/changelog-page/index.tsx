import { startTransition, useEffect, useState } from 'react'
import { PageHeader, PageLayout } from '@/components/layout/page-layout'
import { ChangelogEntry } from '../changelog-entry'
import { useReadingPosition } from '../../hooks/use-reading-position'
import { useReadChangelog } from '../../hooks/use-read-changelog'
import { changelogEntries } from '../../store'

const [latest, ...previousEntries] = changelogEntries

// 日志内容随构建固定。按批补齐时复用已经渲染的文章。
const earlierEntries = previousEntries.map((entry) => (
  <ChangelogEntry key={entry.frontmatter.date} entry={entry} />
))

// 最新一期已占满首屏。回页需要完整高度，首次进入可在正文绘制后补齐历史。
function EarlierEntries({ restoring }: { restoring: boolean }) {
  const [count, setCount] = useState(0)

  useEffect(() => {
    if (restoring || count >= earlierEntries.length) return

    const frame = requestAnimationFrame(() => {
      startTransition(() => setCount(count + 4))
    })

    return () => cancelAnimationFrame(frame)
  }, [restoring, count])

  return restoring ? earlierEntries : earlierEntries.slice(0, count)
}

export default function ChangelogPage() {
  useReadChangelog()

  const { pageRef, restoring } = useReadingPosition()

  return (
    <PageLayout ref={pageRef}>
      <PageHeader title='更新日志' />
      <div className='relative'>
        <ChangelogEntry entry={latest} />
        <EarlierEntries restoring={restoring} />
      </div>
    </PageLayout>
  )
}
