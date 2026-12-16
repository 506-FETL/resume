import { renderToStaticMarkup } from 'react-dom/server'
import { DURATION, EASE } from '../lib/motion'
import { GuideBody } from './guide-body'
import { pages, type Guide } from './content'
import { examples, optimization, templates, writing } from './navigation'

const timing = `:root{--snap:${DURATION.fast}s;--turn:${DURATION.slow}s;--ease:cubic-bezier(${EASE.out.join(',')})}`

type Clients = Record<string, string>

type Stylesheets = (paths: string[]) => string

const icon = '<link rel="icon" type="image/svg+xml" href="/favicon.svg">'

function stylesheetLinks(paths: string[]) {
  return paths.map((path) => `<link rel="stylesheet" href="${path}">`).join('')
}

function guideHead(page: Guide, scripts: Clients, stylesheets: Stylesheets) {
  const section = 'parent' in page ? page.parent.path : page.path
  let styles: string[]
  let client: string | undefined

  if ('tool' in page) {
    styles = ['tools']
    client = scripts['public-tools']
  } else if (page.path === templates.path) {
    styles = ['directory', 'catalog']
  } else if (section === templates.path) {
    styles = ['templates', 'template-layout', 'viewer']
    client = scripts['template-viewer']
  } else if ('slug' in page) {
    styles = ['samples']
  } else if (section === examples.path) {
    styles = ['directory', 'library']
    client = scripts['sample-search']
  } else if (page.path === writing.path) {
    styles = ['directory', 'journal']
    client = scripts['writing-preview']
  } else if (page.path === optimization.path) {
    styles = ['directory', 'optimization']
    client = scripts['revision-demo']
  } else {
    styles = ['lesson', 'writing']
  }

  const links = stylesheets([
    '/guides.css',
    ...['layout', ...styles].map((name) => '/guides/' + name + '.css'),
  ])

  return client
    ? links + `<script type="module" src="${client}"></script>`
    : links
}

function renderGuide(
  page: Guide,
  site: string,
  scripts: Clients,
  fonts: string,
  stylesheets: Stylesheets,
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
    head: icon + fonts + guideHead(page, scripts, stylesheets),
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
    'writing-preview': '/src/guides/writing-preview.ts',
    'revision-demo': '/src/guides/revision-demo.ts',
    'template-viewer': '/src/guides/template-viewer.ts',
  },
  manifest?: Record<string, { file: string }>,
  stylesheets: Stylesheets = stylesheetLinks,
) {
  const fonts = ['latin', 'cjk']
    .map((name) => {
      const src = 'src/home/assets/sketch-' + name + '.woff2'

      return `@font-face{font-family:Guide-${name};font-display:swap;src:url('/${manifest?.[src]?.file ?? src}') format('woff2')}`
    })
    .join('')

  return pages.map((page) =>
    renderGuide(
      page,
      site,
      scripts,
      '<style>' + timing + fonts + '</style>',
      // 目录内联样式会让十张缩略图过早抢占带宽，首张可见纸样反而变慢。
      page.path === templates.path ? stylesheetLinks : stylesheets,
    ),
  )
}
