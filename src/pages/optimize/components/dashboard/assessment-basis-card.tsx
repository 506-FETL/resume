import type { ScoreKey } from '../../types'
import { useId } from 'react'
import { useIsMobile } from '@/hooks/viewport/use-mobile'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { SCORE_LABELS } from '../../const'
import useAtsStore from '../../store'
import ProTips from '../pro-tips'
import ScoresRadarChart from './scores-radar-chart'

export default function AssessmentBasisCard() {
  const report = useAtsStore((s) => s.currentAtsConfig)
  const isMobile = useIsMobile()
  const id = useId()

  if (!report?.scores) return null

  const { scores, meta, readabilityIndex } = report
  const assessment = meta?.assessment
  const sections = assessment?.evaluatedSections ?? []
  const evidence = assessment?.evidenceSignals ?? []
  const target = assessment?.inferredTarget
  const summary = readabilityIndex?.summary

  const details = [
    ...new Set([
      assessment?.candidateProfile,
      assessment?.basisSummary && summary,
    ]),
  ].filter(
    (text) => text && text !== assessment?.basisSummary && text !== target,
  )

  return (
    <section aria-label='评分依据' className='min-w-0 border-t pt-5'>
      <div className='grid min-w-0 items-start gap-x-10 gap-y-2 md:grid-cols-[minmax(0,32%)_minmax(0,1fr)]'>
        <div className='min-w-0'>
          <ScoresRadarChart scores={scores} />
          {target && (
            <p className='text-sm font-medium wrap-anywhere'>{target}</p>
          )}
          {details.map((text) => (
            <p
              key={text}
              className='mt-2 text-sm text-muted-foreground leading-6 wrap-anywhere'
            >
              {text}
            </p>
          ))}
        </div>
        <Accordion type='multiple' className='min-w-0'>
          {(Object.keys(SCORE_LABELS) as ScoreKey[]).map((key) => {
            const score = scores[key]

            if (!score || score.max <= 0) return null

            const labelId = id + key

            const label = (
              <>
                <span className='min-w-0 flex-1'>{SCORE_LABELS[key]}</span>
                <span className='shrink-0 tabular-nums'>
                  {score.score}
                  <span className='text-muted-foreground font-normal'>
                    {' '}
                    / {score.max}
                  </span>
                </span>
              </>
            )

            if (isMobile && score.rationale)
              return (
                <AccordionItem key={key} value={key}>
                  <AccordionTrigger className='items-center gap-2 text-sm'>
                    {label}
                  </AccordionTrigger>
                  <AccordionContent className='leading-6 text-muted-foreground wrap-anywhere'>
                    {score.rationale}
                  </AccordionContent>
                </AccordionItem>
              )

            return (
              <div
                key={key}
                className='border-b py-3 last:border-none md:first:pt-0'
              >
                <h3
                  id={labelId}
                  className='flex items-center gap-2 text-sm font-medium'
                >
                  {label}
                </h3>
                {score.rationale && (
                  <p
                    aria-labelledby={labelId}
                    className='mt-1 text-sm leading-6 text-muted-foreground wrap-anywhere'
                  >
                    {score.rationale}
                  </p>
                )}
              </div>
            )
          })}
        </Accordion>
      </div>
      {(sections.length > 0 || evidence.length > 0) && (
        <dl className='mt-4 space-y-2 border-t py-4 text-sm leading-6'>
          {sections.length > 0 && (
            <div className='flex flex-wrap gap-x-4'>
              <dt className='text-muted-foreground'>评估栏目</dt>
              <dd className='min-w-0 flex-1 wrap-anywhere'>
                {sections.join('、')}
              </dd>
            </div>
          )}
          {evidence.length > 0 && (
            <div className='flex flex-wrap gap-x-4'>
              <dt className='text-muted-foreground'>参考内容</dt>
              <dd className='min-w-0 flex-1 wrap-anywhere'>
                {evidence.join('、')}
              </dd>
            </div>
          )}
        </dl>
      )}
      <ProTips />
    </section>
  )
}
