import { renderToStaticMarkup } from 'react-dom/server'
import { DURATION, EASE } from '../lib/motion'
import { GuideBody } from './guide-body'
import { pages, type Guide } from './content'
import { examples, optimization, templates, writing } from './navigation'

const timing = `:root{--snap:${DURATION.fast}s;--turn:${DURATION.slow}s;--ease:cubic-bezier(${EASE.out.join(',')})}`

type Clients = Record<string, string>

function guideHead(page: Guide, scripts: Clients) {
  const section = 'parent' in page ? page.parent.path : page.path
  let styles: string[]
  let client: string | undefined

  if ('tool' in page) {
    styles = ['tools']
    client = scripts['public-tools']
  } else if (section === templates.path) {
    styles = ['templates', 'template-layout']
  } else if ('slug' in page) {
    styles = ['samples']
  } else if (section === examples.path) {
    styles = ['library']
    client = scripts['sample-search']
  } else {
    styles = ['lesson', 'writing']

    if (page.path === writing.path) styles.push('journal')
    if (page.path === optimization.path) styles.push('optimization')
  }

  const links = ['layout', ...styles]
    .map((name) => `<link rel="stylesheet" href="/guides/${name}.css">`)
    .join('')

  return client
    ? links + `<script type="module" src="${client}"></script>`
    : links
}

function renderGuide(
  page: Guide,
  site: string,
  scripts: Clients,
  fonts: string,
) {
  const trail = [
    { label: '首页', path: '/' },
    ...('parent' in page ? [page.parent] : []),
    page,
  ]

  const data = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.label,
      item: new URL(item.path, site).href,
    })),
  }

  return {
    head: fonts + guideHead(page, scripts),
    path: page.path,
    image: 'image' in page ? page.image : undefined,
    use: 'use' in page ? page.use : undefined,
    title: page.title + ' | GResume',
    description: page.description,
    data,
    body: renderToStaticMarkup(<GuideBody page={page} trail={trail} />),
  }
}

export function renderGuides(
  site: string,
  scripts: Clients = {
    'public-tools': '/src/guides/tools/client.ts',
    'sample-search': '/src/guides/search.ts',
  },
  manifest?: Record<string, { file: string }>,
) {
  const fonts = ['latin', 'cjk']
    .map((name) => {
      const src = 'src/home/assets/sketch-' + name + '.woff2'

      return `@font-face{font-family:Guide-${name};font-display:swap;src:url('/${manifest?.[src]?.file ?? src}') format('woff2')}`
    })
    .join('')

  return pages.map((page) =>
    renderGuide(page, site, scripts, '<style>' + timing + fonts + '</style>'),
  )
}
