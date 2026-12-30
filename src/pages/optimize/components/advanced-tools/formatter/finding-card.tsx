import type { ReviewItem } from './types'
import type { AfterValue, Suggestion } from '@/pages/optimize/types'
import { PencilLine, Undo2 } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import {
  isSuggestionReadyToApply,
  suggestionNeedsUserInput,
} from '@/modules/optimization/domain/ats/result/suggestion-readiness'
import { deepEqual } from '@/modules/optimization/domain/ats/result/values'
import { ValueEditor } from '../../analysis/custom-editor/deferred'
import { editablePassages, passageFields } from './sentences'
import { useMemo, useState } from 'react'
import { Spinner } from '@/components/ui/spinner'
import { PassageEditor } from './passage-editor'
import { TextChanges } from './text-changes'

interface Props {
  item: ReviewItem
  multiple: boolean
  source?: string
  checked: boolean
  saving: boolean
  onApply: () => void
  onCheck: (checked: boolean) => void
  onEdit: (value: Suggestion) => void
}

export default function FindingCard({
  item,
  multiple,
  source,
  checked,
  saving,
  onCheck,
  onApply,
  onEdit,
}: Props) {
  const { original, suggestion, ready, stale } = item
  const synced = item.synced && ready
  const [editing, setEditing] = useState(false)
  const [revision, setRevision] = useState(0)
  const needs = suggestionNeedsUserInput(original)
  const edited = suggestion !== original

  const text =
    suggestion.valueType === 'string' || suggestion.valueType === 'html_string'

  const value =
    needs && !edited && text ? String(original.before ?? '') : suggestion.after

  const indices = useMemo(
    () => (needs ? editablePassages(original) : []),
    [original, needs],
  )

  const direct =
    needs && (suggestion.valueType === 'string' || indices.length > 0)

  const originals = useMemo(
    () =>
      indices.length
        ? passageFields(String(original.before), indices).map(
            (field) => field.text,
          )
        : [],
    [indices, original.before],
  )

  const passages = indices.length ? passageFields(String(value), indices) : []
  const changedCount = passages.filter((p, i) => p.text !== originals[i]).length
  const results = needs && /量化|数据|指标|成果/.test(item.title)
  const open = (editing || direct) && !stale && !synced
  const editable = !stale && !synced
  const location = suggestion.locate

  const title =
    needs && text && !original.before
      ? '填写' + (location.fieldLabel || item.title)
      : results
        ? '补充实际成果'
        : item.title

  const subtitle =
    source ??
    [
      location.sectionLabel,
      location.itemLabel,
      title.includes(location.fieldLabel) ? null : location.fieldLabel,
    ]
      .filter(Boolean)
      .join(' · ')

  function onValueChange(after: AfterValue) {
    const fields = indices.length ? passageFields(String(after), indices) : []

    if (fields.length && fields.every((p, i) => p.text === originals[i])) {
      onEdit(original)

      return
    }

    if (
      deepEqual(after, original.before) ||
      fields.some((p) => !p.text.trim())
    ) {
      onEdit({ ...original, after, requiresUserInput: true })

      return
    }

    const candidate = { ...suggestion, after, requiresUserInput: false }

    onEdit({
      ...candidate,
      requiresUserInput: !isSuggestionReadyToApply(candidate),
    })
  }

  function reset() {
    onEdit(original)
    setRevision((n) => n + 1)
  }

  return (
    <article className='flex min-w-0 items-start gap-3 py-5 wrap-anywhere md:py-6'>
      {multiple && (
        <Checkbox
          className='mt-1'
          aria-label={'选择' + item.title}
          disabled={!ready}
          checked={checked}
          onCheckedChange={(v) => onCheck(v === true)}
        />
      )}
      <div className='min-w-0 flex-1 space-y-3'>
        <header className='flex flex-wrap items-start justify-between gap-x-4 gap-y-2'>
          <div className='space-y-1'>
            <h3 className='text-base font-semibold'>{title}</h3>
            <p className='text-[13px] text-muted-foreground'>{subtitle}</p>
          </div>
          {item.conflict && (
            <span className='text-sm text-amber-800 dark:text-amber-300'>
              同一处请选一种改法
            </span>
          )}
        </header>
        {stale ? (
          <p className='text-sm text-muted-foreground'>
            原文已修改，请重新检测。
          </p>
        ) : synced ? (
          <p className='text-sm'>已写入简历，报告待同步。</p>
        ) : open ? (
          <div className='min-w-0 space-y-3'>
            {passages.length ? (
              <PassageEditor
                passages={passages}
                originals={originals}
                onChange={onValueChange}
              />
            ) : suggestion.valueType === 'string' ? (
              <Textarea
                autoFocus={!direct}
                aria-label={'修改' + item.field}
                value={String(value ?? '')}
                onChange={(e) => onValueChange(e.target.value)}
                className='min-h-11 resize-none leading-6 shadow-none'
                rows={1}
              />
            ) : (
              <ValueEditor
                key={revision}
                kind={suggestion.kind}
                valueType={suggestion.valueType}
                value={value}
                onChange={onValueChange}
              />
            )}
          </div>
        ) : (
          <TextChanges suggestion={suggestion} />
        )}
        {!passages.length &&
          edited &&
          !ready &&
          !stale &&
          !deepEqual(value, original.before) && (
            <p className='text-sm text-muted-foreground'>请填写完整内容。</p>
          )}
        {!stale && (!open || !passages.length || changedCount > 0) && (
          <div className='flex flex-wrap items-center justify-end gap-2 empty:hidden'>
            {open && changedCount > 0 && ready && (
              <span
                role='status'
                className='mr-auto text-sm text-muted-foreground'
              >
                已改 {changedCount} 句
                {multiple ? '，勾选后可一起保存' : '，其余原文保留'}
              </span>
            )}
            {open && !passages.length && edited && (
              <Button
                size='sm'
                variant='ghost'
                onClick={reset}
                aria-label='还原建议'
                className='mr-auto'
              >
                <Undo2 />
                还原
              </Button>
            )}
            {editable && !direct && (
              <Button
                size='sm'
                variant={ready || open ? 'ghost' : 'default'}
                onClick={() => {
                  if (open && !multiple) reset()

                  setEditing(!open)
                }}
              >
                {!open && <PencilLine />}
                {open
                  ? multiple
                    ? '收起'
                    : '取消'
                  : needs && !ready
                    ? '补充内容'
                    : '编辑'}
              </Button>
            )}
            {!multiple && (ready || open) && (
              <Button
                size='sm'
                disabled={!ready || saving}
                aria-busy={saving}
                onClick={onApply}
              >
                {saving && <Spinner />}
                {synced ? '同步报告' : open ? '保存到简历' : '应用修改'}
              </Button>
            )}
          </div>
        )}
      </div>
    </article>
  )
}
