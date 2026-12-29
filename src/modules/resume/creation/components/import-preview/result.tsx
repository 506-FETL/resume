import type { ResumeSchema } from '@/modules/resume/contracts/schema/form'
import { resumeHtmlToText } from '@/lib/html/resume-text'
import { SECTION_LABELS } from '@/modules/optimization/domain/preparation/const'
import { cn } from '@/lib/utils'
import { populatedSections } from '@/modules/resume/creation/utils'
import { REVIEW_MODULES } from '@/modules/resume/creation/const'

export function ImportedContent({ content }: { content: ResumeSchema }) {
  const sections = populatedSections(content)

  return (
    <article aria-label='已填充的简历内容' className='space-y-6 wrap-anywhere'>
      <header className='space-y-2'>
        <h3 className='text-xl font-semibold'>
          {content.basics.name || '姓名待补充'}
        </h3>
        <p className='text-sm text-muted-foreground'>
          {[content.basics.phone, content.basics.email]
            .filter(Boolean)
            .join(' · ') || '联系方式待补充'}
        </p>
      </header>
      {REVIEW_MODULES.filter(
        (module) =>
          module.section !== 'basics' && sections.includes(module.section),
      ).map((module) => {
        const section = content[module.section] as unknown as Record<
          string,
          unknown
        >

        const rows = module.arrayKey
          ? (section[module.arrayKey] as Record<string, unknown>[])
          : [section]

        return (
          <section key={module.section} className='space-y-3'>
            <h4 className='flex items-center gap-3 text-sm font-semibold after:h-px after:flex-1 after:bg-border'>
              {SECTION_LABELS[module.section]}
            </h4>
            {rows.map((row, index) => (
              <div
                key={String(row.entryId ?? index)}
                className='flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm leading-6'
              >
                {module.fields.map((field, fieldIndex) => {
                  const value = row[field.key]

                  const text = Array.isArray(value)
                    ? value.filter(Boolean).join(' — ')
                    : resumeHtmlToText(String(value ?? ''))

                  if (!text || text === '不填') return null

                  return (
                    <p
                      key={field.key}
                      className={cn(
                        field.kind === 'rich'
                          ? 'w-full whitespace-pre-wrap text-foreground/80'
                          : fieldIndex === 0
                            ? 'font-medium'
                            : 'text-muted-foreground',
                        field.kind === 'duration' &&
                          'text-xs tabular-nums sm:ml-auto',
                      )}
                    >
                      {text}
                    </p>
                  )
                })}
              </div>
            ))}
          </section>
        )
      })}
    </article>
  )
}
