import type { JobDescriptionComparisonResult } from '../types'
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from '@/components/ui/accordion'
import { CopyText } from '../../presentation/workspace'

export default function ComparisonResultView({
  result,
}: {
  result: JobDescriptionComparisonResult
}) {
  const items = result.sectionMatches

  const hasDetails =
    items.length + result.strengths.length + result.risks.length > 0

  return (
    <section className='space-y-4 border-b pb-5'>
      <header className='flex flex-wrap items-center justify-between gap-2'>
        <h3 className='text-base font-semibold'>岗位分析</h3>
        <CopyText
          text={[result.summary, ...result.recommendations].join('\n')}
          label='复制建议'
        />
      </header>
      <p className='leading-6'>{result.summary}</p>
      {result.recommendations.length > 0 && (
        <ol className='list-decimal space-y-2 pl-5 leading-6 marker:text-muted-foreground'>
          {result.recommendations.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ol>
      )}
      {hasDetails && (
        <Accordion type='single' collapsible>
          <AccordionItem value='details'>
            <AccordionTrigger className='py-2'>
              查看优势、差距和栏目建议
            </AccordionTrigger>
            <AccordionContent className='space-y-3 leading-6'>
              {result.strengths.map((item) => (
                <div key={item}>
                  <b>优势 </b>
                  {item}
                </div>
              ))}
              {result.risks.map((item) => (
                <div key={item}>
                  <b>差距 </b>
                  {item}
                </div>
              ))}
              {items.map((item) => (
                <div key={item.sectionKey}>
                  <b>{item.sectionLabel} </b>
                  {item.analysis}
                </div>
              ))}
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      )}
    </section>
  )
}
