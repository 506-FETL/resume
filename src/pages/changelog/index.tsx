import { PageHeader, PageLayout } from '@/components/layout/page-layout'
import { ChangelogEntry } from './components/changelog-entry'
import { useReadingPosition } from './hooks/use-reading-position'
import { useReadChangelog } from './hooks/use-read-changelog'
import { changelogEntries } from './store'

export default function ChangelogPage() {
  useReadChangelog()

  const pageRef = useReadingPosition()

  return (
    <PageLayout ref={pageRef}>
      <PageHeader title='更新日志' />
      <div className='relative'>
        {changelogEntries.map((entry) => (
          <ChangelogEntry key={entry.frontmatter.date} entry={entry} />
        ))}
      </div>
    </PageLayout>
  )
}
