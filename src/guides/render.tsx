import { renderToStaticMarkup } from 'react-dom/server'
import { GuideBody } from './guide-body'
import { pages, type Guide } from './content'
import { examples, templates, optimization } from './navigation'

function renderGuide(page: Guide, site: string, toolScript: string) {
  const trail = [
    { label: '首页', path: '/' },
    ...('tool' in page
      ? [optimization]
      : 'image' in page
        ? [templates]
        : 'slug' in page
          ? [examples]
          : []),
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
    head:
      'tool' in page
        ? `<link rel="stylesheet" href="/guides/tools.css"><script type="module" src="${toolScript}"></script>`
        : page.path === templates.path || 'image' in page
          ? '<link rel="stylesheet" href="/guides/templates.css">'
          : '',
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
  toolScript = '/src/guides/tools/client.ts',
) {
  return pages.map((page) => renderGuide(page, site, toolScript))
}
