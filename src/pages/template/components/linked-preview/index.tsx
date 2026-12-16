import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { publishedPreview } from '@/features/template-catalog/utils'
import { templateIdSchema } from '@/lib/resume-template/identity'
import { useTemplatePageStore } from '../../store'

export default function LinkedPreview() {
  const [params, setParams] = useSearchParams()
  const [attempt, setAttempt] = useState(0)
  const [error, setError] = useState<'missing' | 'network' | null>(null)
  const open = useTemplatePageStore((state) => state.previewOpen)

  useEffect(() => {
    if (!params.size) return

    const id = templateIdSchema.safeParse(params.get('preview'))
    const clear = () => setParams({}, { replace: true })

    if (open || !id.success || params.getAll('preview').length !== 1) {
      clear()

      return
    }

    let active = true

    import('@/lib/resume-template/source')
      .then(({ resumeTemplateSource }) =>
        active
          ? resumeTemplateSource.getTemplateCatalogEntry(id.data, {
              force: true,
            })
          : null,
      )
      .then((entry) => {
        if (!active || useTemplatePageStore.getState().previewOpen) return
        if (!entry?.listed || entry.item.templateId !== id.data) {
          setError('missing')

          return
        }

        const item = entry.item
        const defaultPreview = publishedPreview(item, item.defaultExample, null)

        if (!defaultPreview) throw Error('缺少默认预览')

        const trigger = document.querySelector<HTMLButtonElement>(
          '.template-directory header button',
        )

        useTemplatePageStore
          .getState()
          .showPreview(
            { ...item, defaultPreview },
            item.defaultExample,
            trigger,
          )

        clear()
      })
      .catch(() => {
        if (active) setError('network')
      })

    return () => {
      active = false
    }
  }, [params, setParams, attempt, open])

  if (!params.has('preview') || open) return null
  if (!error)
    return (
      <span role='status' className='sr-only'>
        正在打开指定模板
      </span>
    )

  return (
    <div role='alert' className='mx-5 mb-3 flex items-center gap-3 text-sm'>
      {error === 'missing'
        ? '这套模板已下架或不存在，请选择其他模板。'
        : '暂时无法打开指定模板。'}
      {error === 'network' && (
        <Button
          size='sm'
          variant='outline'
          onClick={() => {
            setError(null)
            setAttempt((n) => n + 1)
          }}
        >
          重试
        </Button>
      )}
      <Button
        size='sm'
        variant='ghost'
        onClick={() => setParams({}, { replace: true })}
      >
        关闭
      </Button>
    </div>
  )
}
