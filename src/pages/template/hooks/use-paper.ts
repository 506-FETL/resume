import type { TemplateCardSummary } from '@/modules/template/adapters/source/types'
import { exampleKey } from '@/modules/template/adapters/source/types'
import { useTemplatePageStore } from '../store'

/** 仅默认示例有目录小图。更换示例后，左右两处都必须跟随同一版本的发布图。 */
export function usePaper(item: TemplateCardSummary) {
  const selection = useTemplatePageStore(
    (s) => s.selectedExamples[item.templateId],
  )

  const current =
    selection?.templateVersion === item.currentVersion ? selection : undefined

  const example = current?.example ?? item.defaultExample
  const standard = exampleKey(example) === exampleKey(item.defaultExample)
  const preview = standard ? item.defaultPreview : current?.preview
  const thumbnail = standard ? (item.cardPreview ?? preview) : preview

  return { example, thumbnail, preview }
}
