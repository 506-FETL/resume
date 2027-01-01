import { Briefcase } from 'lucide-react'
import type { ResumeProfile } from '@/modules/resume/creation/contracts/drafts'
import {
  type ORDERType,
  SECTION_LABELS,
} from '@/modules/resume/contracts/fields'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { toast } from 'sonner'
import { AnimatedContent } from '@/components/motion/animated-content'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { ContentSkeleton } from '@/components/loading-skeleton'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { DURATION } from '@/lib/motion'
import { PROFILE_GUIDES } from '@/modules/optimization/domain/preparation/const'
import {
  addPreparationExample,
  clearImportedSource,
} from '@/modules/optimization/flows/preparation/editor'
import { usePreparationRecord } from '@/modules/optimization/flows/preparation/hooks'
import useResumeStore from '@/modules/resume/store/form'
import { useResumeReviewStore } from '@/pages/resume/editor/review-store'

interface PreparationContentProps {
  open: boolean
  enabled: boolean
  selected: ResumeProfile | null
  setSelected: (profile: ResumeProfile) => void
  busy: boolean
  setBusy: (busy: boolean) => void
  onEdit: (request: { resumeId: string; section: ORDERType }) => void
}

export default function PreparationContent({
  open,
  enabled,
  selected,
  setSelected,
  busy,
  setBusy,
  onEdit,
}: PreparationContentProps) {
  const resumeId = useResumeStore((state) => state.currentResumeId)
  const reviewActive = useResumeReviewStore((state) => state.active)

  const { record, loading, error, ownerId, retry } = usePreparationRecord(
    resumeId,
    enabled,
  )

  const reducedMotion = useReducedMotion()
  const profile = selected ?? record?.profile ?? 'graduate'
  const guide = PROFILE_GUIDES[profile]

  const copyExample = async () => {
    if (!resumeId || busy || reviewActive || !record) return

    setBusy(true)

    try {
      const added = await addPreparationExample({
        resumeId,
        ownerId,
        profile,
        isReviewing: () => useResumeReviewStore.getState().active,
      })

      if (!added) return

      toast.success('示例已新增，请改成你自己的经历')
      onEdit(added)
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : '示例来源保存失败，尚未添加示例',
      )
    } finally {
      setBusy(false)
    }
  }

  const removeSource = async () => {
    if (!resumeId || busy) return

    setBusy(true)

    try {
      await clearImportedSource(resumeId, ownerId)

      toast.success('保留的导入原文已删除，简历正文不受影响')
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : '删除失败，请重试')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {loading ? (
        <ContentSkeleton label='正在读取填写记录' className='px-0' />
      ) : error ? (
        <div role='alert'>
          <p>{error}</p>
          <Button variant='outline' onClick={retry} disabled={!open}>
            重试
          </Button>
        </div>
      ) : (
        <>
          <div className='flex flex-wrap items-center justify-between gap-3'>
            <Label htmlFor='preparation-profile'>求职阶段</Label>
            <Select
              value={profile}
              disabled={!open}
              onValueChange={(value) => setSelected(value as ResumeProfile)}
            >
              <SelectTrigger
                leadingIcon={<Briefcase />}
                id='preparation-profile'
                className='w-40'
                style={{
                  transitionDuration: `${reducedMotion ? 0 : DURATION.fast}s`,
                }}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent
                position='popper'
                style={{
                  animationDuration: `${reducedMotion ? 0 : DURATION.fast}s`,
                }}
              >
                {Object.entries(PROFILE_GUIDES).map(([key, value]) => (
                  <SelectItem key={key} value={key}>
                    {value.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className='relative'>
            <AnimatedContent
              animationKey={profile}
              mode='popLayout'
              className='space-y-5'
            >
              <section className='space-y-2.5' aria-label='写什么'>
                <h3 className='text-sm font-medium'>写什么</h3>
                <ol className='list-decimal space-y-2 pl-4 text-sm leading-6 text-muted-foreground'>
                  {guide.steps.map((tip) => (
                    <li key={tip}>{tip}</li>
                  ))}
                </ol>
              </section>
              <Card size='sm' className='gap-3 shadow-none ring-inset'>
                <CardHeader>
                  <CardTitle>{SECTION_LABELS[guide.section]}示例</CardTitle>
                </CardHeader>
                <CardContent className='text-sm leading-6'>
                  {guide.example}
                </CardContent>
                <CardFooter className='flex-wrap justify-between gap-3'>
                  <span className='text-xs text-muted-foreground'>
                    添加后，请改成你的真实经历。
                  </span>
                  <Button
                    variant='outline'
                    size='sm'
                    disabled={!open || busy || reviewActive || !record}
                    onClick={copyExample}
                  >
                    {busy ? '正在添加…' : '添加并编辑'}
                  </Button>
                </CardFooter>
              </Card>
            </AnimatedContent>
          </div>
          {record?.sourceText || record?.unassignedText ? (
            <Accordion type='single' collapsible className='border-t'>
              <AccordionItem value='source'>
                <AccordionTrigger
                  className='min-w-0'
                  style={{
                    transitionDuration: `${reducedMotion ? 0 : DURATION.fast}s`,
                  }}
                >
                  <span className='truncate'>
                    导入原文
                    {record.sourceName ? ` · ${record.sourceName}` : ''}
                  </span>
                </AccordionTrigger>
                <AccordionContent
                  style={{
                    animationDuration: `${reducedMotion ? 0 : DURATION.base}s`,
                  }}
                  className='space-y-3'
                >
                  <p className='text-xs text-muted-foreground'>
                    仅保存在本浏览器，不会导出。
                  </p>
                  {record.sourceText && (
                    <pre className='max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-muted p-3 font-sans text-sm'>
                      {record.sourceText}
                    </pre>
                  )}
                  {record.unassignedText && (
                    <>
                      <h4 className='text-sm font-medium'>未归类内容</h4>
                      <pre className='max-h-40 overflow-auto whitespace-pre-wrap break-words font-sans text-sm'>
                        {record.unassignedText}
                      </pre>
                    </>
                  )}
                  <Button
                    variant='outline'
                    size='sm'
                    disabled={!open || busy}
                    onClick={removeSource}
                  >
                    删除原文
                  </Button>
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          ) : null}
        </>
      )}
    </>
  )
}
