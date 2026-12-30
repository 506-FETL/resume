import { useMemo, useState } from 'react'
import { ArrowUpToLine, PencilLine, Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import type { ResumeSchema } from '@/modules/resume/contracts/schema/form'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { ValueEditor } from '../../analysis/custom-editor/deferred'
import useAtsStore from '@/pages/optimize/store'
import { formatToolError } from '@/modules/optimization/ui/tools/config'
import { EditResume } from '../presentation/workspace'
import { SourcePicker } from './source-picker'
import { suggestGuide } from './utils'
import {
  experienceFields,
  matchExperiences,
  prioritizeLine,
} from './experience'
import { validDraft, saveExperience } from './save'
import { HighlightedLine } from '../job-description/comparison/local-comparison'

interface Props {
  resume: ResumeSchema
  id: string
  sessionKey: string
  description: string
}

export default function ExperienceEditor({
  resume,
  id,
  sessionKey,
  description,
}: Props) {
  const samples = useMemo(() => experienceFields(resume), [resume])

  const { ranked, hasTerms } = useMemo(
    () => matchExperiences(samples, description),
    [samples, description],
  )

  const [selected, setSelected] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const source = ranked.find((r) => r.sample.key === selected) ?? ranked[0]
  const entry = source?.sample
  const draftKey = sessionKey + ':' + entry?.key
  const draft = useAtsStore((s) => s.writingDrafts[draftKey])
  const setDraft = useAtsStore((s) => s.setWritingDraft)

  const topic = useMemo(() => {
    if (!entry) return

    const topics = suggestGuide(resume).topics

    return (
      topics.find((t) => t.words.some((w) => description.includes(w))) ??
      topics.find((t) => t.words.some((w) => entry.text.includes(w)))
    )
  }, [entry, resume, description])

  if (!entry)
    return (
      <div className='space-y-4 py-6'>
        <h3 className='text-base font-medium'>还没有可改写的经历</h3>
        <EditResume id={id} />
      </div>
    )

  const hits = source.hits.map((t) => t.term)
  const stale = !!draft && draft.before !== entry.html
  const changed = draft && draft.after !== draft.before
  const promote = !draft && prioritizeLine(entry.html, hits)
  const canSave = changed && !stale && validDraft(draft.after)

  function start(after: string) {
    setSelected(entry.key)
    setDraft(draftKey, { before: entry.html, after })
    setError('')
  }

  async function save() {
    const context = useAtsStore.getState().getAdvancedToolResumeContext()

    if (!context || context.resume !== resume || !draft || !canSave || saving)
      return

    setError('')
    setSaving(true)

    try {
      if (await saveExperience(entry, draft.before, draft.after, context)) {
        setDraft(draftKey)
        toast.success('已保存到简历')
      }
    } catch (e) {
      setError(formatToolError(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className='min-w-0 space-y-5' aria-label='改写经历'>
      <div className='flex items-center gap-2' inert={saving}>
        <SourcePicker
          samples={ranked.map((r) => r.sample)}
          source={entry}
          onSelect={(key) => {
            setSelected(key)
            setError('')
          }}
        />
        {!draft && (
          <Button size='sm' onClick={() => start(entry.html)}>
            <PencilLine />
            编辑经历
          </Button>
        )}
      </div>
      {entry.detail && (
        <p className='-mt-3 text-sm text-muted-foreground'>{entry.detail}</p>
      )}
      {draft ? (
        <div className='space-y-3'>
          <div className='max-w-full wrap-anywhere' inert={saving}>
            <ValueEditor
              key={draftKey + revision}
              valueType='html_string'
              value={draft.after}
              onChange={(value) => {
                if (typeof value === 'string') {
                  setDraft(draftKey, { ...draft, after: value })
                  setError('')
                }
              }}
            />
          </div>
          {stale ? (
            <p role='alert' className='text-sm text-destructive'>
              原文已变化，不能覆盖。请复制草稿后取消编辑。
            </p>
          ) : error ? (
            <p role='alert' className='text-sm text-destructive'>
              {error}
            </p>
          ) : changed && !canSave ? (
            <p className='text-sm text-destructive'>
              请填写经历并删掉待补充标记。
            </p>
          ) : null}
          <div className='flex flex-wrap items-center justify-end gap-1'>
            {changed && !stale && (
              <Button
                className='mr-auto'
                size='sm'
                variant='ghost'
                disabled={saving}
                onClick={() => {
                  start(entry.html)
                  setRevision((v) => v + 1)
                }}
              >
                <Undo2 />
                还原
              </Button>
            )}
            <Button
              variant='ghost'
              size='sm'
              disabled={saving}
              onClick={() => {
                setDraft(draftKey)
                setError('')
              }}
            >
              取消
            </Button>
            <Button
              disabled={!canSave || saving}
              aria-busy={saving}
              onClick={save}
            >
              {saving && <Spinner />}保存到简历
            </Button>
          </div>
          {topic && (
            <details className='border-t pt-3 text-sm text-muted-foreground'>
              <summary className='cursor-pointer'>这段怎么写？</summary>
              <p className='mt-2 leading-6'>{topic.question}</p>
            </details>
          )}
        </div>
      ) : (
        <>
          <ul
            aria-label='经历原文'
            className='list-disc space-y-3 pl-4 text-[15px] leading-7 wrap-anywhere marker:text-muted-foreground/60'
          >
            {Array.from(entry.text.matchAll(/[^\n]+/g)).map(
              ({ 0: line, index }, position) => (
                <li key={index} className='pl-1'>
                  <HighlightedLine text={line} terms={hits} />
                  {promote &&
                    promote.line === position &&
                    promote.text === line && (
                      <Button
                        className='mt-1 flex gap-1 px-2 text-sm'
                        variant='outline'
                        size='sm'
                        onClick={() => start(promote.html)}
                      >
                        <ArrowUpToLine />
                        提到首行
                      </Button>
                    )}
                </li>
              ),
            )}
          </ul>
          {hasTerms && !ranked[0].hits.length && (
            <p className='border-t pt-4 text-sm text-muted-foreground'>
              没找到相同表述，可以直接编辑经历。
            </p>
          )}
        </>
      )}
    </section>
  )
}
