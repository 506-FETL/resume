import { articles } from '../articles'
import { featured } from '../featured'
import { examples } from '../../navigation'
import { engineering } from './engineering'
import { product } from './product'
import { operations } from './operations'
import { management } from './management'
import { campus } from './campus'

export const samples = [
  ...engineering,
  ...product,
  ...operations,
  ...management,
  ...campus,
].map((sample) => {
  const template = featured.find((item) => item.id === sample.templateId)
  const article = articles.find((item) => item.topic === sample.topic)

  if (!template || !article)
    throw new Error('范例缺少对应模板或指南 ' + sample.slug)

  return {
    ...sample,
    shortLabel: sample.label.replace(/简历范例$/, ''),
    title: sample.label + ' · ' + sample.project,
    template,
    article,
    lead: 'sample' in article.action && article.action.sample === sample.slug,
    use: template.use,
    path: examples.path + '/' + sample.slug,
  }
})

export type Sample = (typeof samples)[number] & { templateTip?: string }

export const developer = samples.find(
  (item) => item.slug === 'frontend-developer',
)!
