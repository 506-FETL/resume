import type { MDXContent } from 'mdx/types'
import type {
  ChangelogEntry,
  ChangelogFrontmatter,
} from '@/features/changelog/types'

const modules = import.meta.glob('./content/*.mdx', { eager: true }) as Record<
  string,
  {
    default: MDXContent
    frontmatter: ChangelogFrontmatter
  }
>

export function loadChangelogEntries(): ChangelogEntry[] {
  return Object.values(modules)
    .map((mod) => ({
      frontmatter: mod.frontmatter,
      Content: mod.default,
    }))
    .sort((a, b) => b.frontmatter.date.localeCompare(a.frontmatter.date))
}

// 日志日期是固定的年、月、日，不参与相对时间换算。
export function formatDate(date: string) {
  const [year, month, day] = date.split('-')

  return `${year}年${Number(month)}月${Number(day)}日`
}
