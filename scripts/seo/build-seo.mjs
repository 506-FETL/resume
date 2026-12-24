import { dirname } from 'node:path'
import { mkdir, readFile, writeFile, unlink } from 'node:fs/promises'
import { JSDOM } from 'jsdom'
import { site, noindex, verification } from './seo-config.mjs'
import { buildFirstResumePages } from '../public-pages/first-resume.mjs'
import { workspaceDataFiles, workspaceHints } from '../workspace/opening.mjs'
import { renderPublicPages } from '../public-pages/render.mjs'

const title = '在线简历平台，简历制作、AI 优化与投递跟进 | GResume'

const description =
  '在 GResume 选模板制作简历，或导入 PDF、Word 简历。参考岗位范例，用 AI 对照职位要求修改项目经历，按岗位保存不同版本，跟进投递和面试进度。'

const website = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: 'GResume',
  url: site.href,
  inLanguage: 'zh-CN',
}

const manifest = JSON.parse(await readFile('dist/.vite/manifest.json', 'utf8'))
const home = manifest['src/home/index.tsx']

const styles = await readFile(
  'dist/' + manifest['src/home/homepage.css'].file,
  'utf8',
)

const fonts = ['cjk', 'latin'].map((name) => {
  const { file } = manifest['src/home/assets/sketch-' + name + '.woff2']

  return `<link rel="preload" as="font" type="font/woff2" crossorigin href="/${file}">`
})

// 提前下载渲染器，让小入口可以同时启动路由和数据请求。
const renderers = manifest['index.html'].dynamicImports
  .map((key) => manifest[key])
  .filter(({ name, isDynamicEntry }) => isDynamicEntry && name === 'client')

if (renderers.length !== 1) throw new Error('无法识别 React DOM 渲染入口')

const [renderer] = renderers

const app = await readFile('dist/index.html', 'utf8')

// 应用的共用模块和样式可随 HTML 开始下载，样式仍由 Vite 按原顺序启用。
const appEntry = manifest['src/workspace-app.tsx']

const session = Object.values(manifest).find(({ file }) =>
  file.startsWith('assets/workspace-session-'),
)

// 身份和页面同时准备，避免外壳抢占连接，导致重复渲染身份骨架。
const sessionFiles = [
  session.file,
  ...session.imports
    .filter((key) => !manifest[key].isEntry)
    .map((key) => manifest[key].file),
]

// 小型共用依赖随 HTML 发现。让主脚本与认证优先下载，避免大包争抢首屏带宽。
const uiFiles = appEntry.imports
  .map((key) => manifest[key].file)
  .filter((file) =>
    /^assets\/(workspace-ui|ui-core|common-ui|tab-primitives)-/.test(file),
  )

// 只让两个具有访客首屏的入口提前发现这段代码，避免排在整页交互组件之后。
const starter = Object.values(manifest).find(
  ({ name }) => name === 'first-resume',
)

if (!starter) throw new Error('未找到工作台和简历库的首屏模块')

const starterHint = `<link rel="modulepreload" crossorigin href="/${starter.file}">`

// 简历库保留原有移动端预加载，工作台优先启动身份确认和摘要读取。
const mobileShell = manifest[
  'src/app/layout/workspace/dashboard-shell.tsx'
].imports
  .map((key) => manifest[key].file)
  .filter((file) => /^assets\/workspace-(motion|runtime)-/.test(file))

// 简历列表查询依赖共用字段和卡片控制器。卡片本身仍按身份和索引结果加载。
const libraryHints = manifest['src/pages/resume/store/visit.ts'].imports
  .map((key) => manifest[key].file)
  .filter((file) => /^assets\/(resume-cards|cards)-/.test(file))
  .map((file) => `<link rel="modulepreload" crossorigin href="/${file}">`)
  .join('')

function preloadModules(files) {
  return files
    .map((file) => `<link rel="modulepreload" crossorigin href="/${file}">`)
    .join('\n    ')
}

const commonHints = preloadModules([renderer.file, ...sessionFiles])

const appHints = (styles = appEntry.css) =>
  [
    `<link rel="modulepreload" crossorigin href="/${appEntry.file}">`,
    ...styles.map(
      (file) => `<link rel="preload" as="style" crossorigin href="/${file}">`,
    ),
    ...uiFiles.map(
      (file) => `<link rel="modulepreload" crossorigin href="/${file}">`,
    ),
  ].join('\n    ')

const { body, guides } = await renderPublicPages(site, manifest)

const pages = [
  { path: '/', title, description, data: website, body },
  ...guides,
]

const links = new Map()
const paths = new Set(pages.map((page) => page.path))

if (
  paths.size !== pages.length ||
  new Set(pages.map((page) => page.title)).size !== pages.length ||
  new Set(pages.map((page) => page.description)).size !== pages.length
) {
  throw new Error('公开页面网址、标题或摘要重复')
}

function renderDocument({
  path,
  title,
  description,
  data,
  body,
  head: guideHead,
  image: preview,
  use,
}) {
  const url = new URL(path, site)

  const image = new URL(preview ? preview + '-share.webp' : 'gresume.jpg', site)

  const meta = [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}">`,
    `<link rel="canonical" href="${url}">`,
    '<meta property="og:type" content="website">',
    '<meta property="og:locale" content="zh_CN">',
    '<meta property="og:site_name" content="GResume">',
    `<meta property="og:title" content="${title}">`,
    `<meta property="og:description" content="${description}">`,
    `<meta property="og:url" content="${url}">`,
    `<meta property="og:image" content="${image}">`,
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    `<meta property="og:image:alt" content="${preview ? title : 'GResume 简历工作台与岗位版本示例'}">`,
    '<meta name="twitter:card" content="summary_large_image">',
    `<script type="application/ld+json">${JSON.stringify(data).replaceAll('<', '\\u003c')}</script>`,
  ]

  if (noindex) meta.push('<meta name="robots" content="noindex">')

  let html

  if (path === '/') {
    const shell = new JSDOM(app)
    const head = shell.window.document.head

    for (const { name, value } of verification) {
      const tag = shell.window.document.createElement('meta')

      tag.name = name
      tag.content = value
      head.append(tag)
    }

    head.querySelector('meta[name="robots"]').remove()
    head.querySelector('title').remove()

    head.insertAdjacentHTML(
      'beforeend',
      [
        ...meta,
        ...fonts,
        `<link rel="modulepreload" crossorigin href="/${renderer.file}">`,
        `<style>${styles}</style>`,
        `<link rel="modulepreload" crossorigin href="/${home.file}">`,
      ].join('\n    '),
    )

    html = shell
      .serialize()
      .replace('<div id="root"></div>', () => `<div id="root">${body}</div>`)
  } else {
    html = `<!doctype html><html lang="zh-CN"><head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  ${guideHead}
  ${meta.join('\n  ')}
  </head><body>${body}</body></html>`
  }

  const document = new JSDOM(html).window.document

  if (
    Boolean(
      document.querySelector('meta[name="robots"][content="noindex"]'),
    ) !== noindex ||
    document.querySelectorAll('main h1').length !== 1 ||
    !document.querySelector('a[href="/workspace"]') ||
    document.querySelector('link[rel="canonical"]')?.href !== url.href
  )
    throw new Error('请检查公开页面正文、索引设置和规范网址 ' + path)

  const outgoing = new Set()

  links.set(path, outgoing)

  for (const anchor of document.querySelectorAll('a[href^="#"]')) {
    if (!document.getElementById(anchor.getAttribute('href').slice(1)))
      throw new Error('页内链接缺少目标 ' + path + anchor.getAttribute('href'))
  }

  for (const anchor of document.querySelectorAll('a[href^="/"]')) {
    const target = anchor.getAttribute('href')

    if (paths.has(target)) {
      outgoing.add(target)
      continue
    }

    if (
      target !== use &&
      !(preview && target === preview + '.webp') &&
      !['/resume', '/optimize', '/template', '/workspace', '/tracker'].includes(
        target,
      )
    )
      throw new Error('无效的公开页面链接 ' + target)
  }

  return html
}

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${pages.map((page) => `  <url><loc>${new URL(page.path, site)}</loc>${page.image ? `<image:image><image:loc>${new URL(page.image + '.webp', site)}</image:loc></image:image>` : ''}</url>`).join('\n')}
</urlset>
`

const robots = await readFile('public/robots.txt', 'utf8')

const xml = new JSDOM(sitemap, { contentType: 'application/xml' }).window
  .document

if (xml.querySelectorAll('url > loc').length !== pages.length)
  throw new Error('站点地图条目缺失')

for (const page of guides) {
  if (!page.image) continue

  for (const suffix of ['', '-small', '-share']) {
    const file = 'dist' + page.image + suffix + '.webp'
    const data = await readFile(file)

    if (data.toString('ascii', 8, 12) !== 'WEBP')
      throw Error('无效 WebP ' + file)
  }
}

const files = pages.map((page) => ({
  file: page.path === '/' ? 'dist/index.html' : `dist${page.path}.html`,
  html: renderDocument(page),
}))

const reachable = new Set(['/', ...links.get('/')])

for (const path of links.get('/')) {
  for (const target of links.get(path)) reachable.add(target)
}

for (const path of paths) {
  if (!reachable.has(path)) throw new Error('从首页两次点击无法到达 ' + path)
}

await Promise.all([
  buildFirstResumePages(
    app,
    (path) =>
      path === 'workspace'
        ? workspaceHints() +
          preloadModules([
            ...sessionFiles,
            ...workspaceDataFiles(manifest, sessionFiles),
          ]) +
          starterHint
        : starterHint +
          commonHints +
          appHints(appEntry.css.slice(1)) +
          libraryHints,
    appEntry.css[0],
    mobileShell,
  ),
  writeFile(
    'dist/app.html',
    app.replace('</head>', commonHints + appHints() + '\n  </head>'),
  ),
  writeFile('dist/404.html', app),
  ...files.map(async ({ file, html }) => {
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, html)
  }),
  writeFile(
    'dist/robots.txt',
    `${robots.trim()}\n\nSitemap: ${site}sitemap.xml\n`,
  ),
  writeFile('dist/sitemap.xml', sitemap),
])

// 清单只供本次预渲染查找入口，生产站点无需公开源码目录和模块图。
if (process.env.VERCEL_ENV) await unlink('dist/.vite/manifest.json')
