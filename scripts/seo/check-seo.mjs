import { preview } from 'vite'
import { site } from './seo-config.mjs'
import { auditSite, publicUrls } from './seo-audit.mjs'

const local = process.argv.includes('--local')

const server = local
  ? await preview({
      preview: { host: '127.0.0.1', port: 4295, open: false },
      logLevel: 'error',
    })
  : null

const origin = server?.resolvedUrls.local[0] ?? site.href

try {
  const expected = await publicUrls()
  const { issues } = await auditSite(expected, origin, local)

  if (issues.length) {
    console.error(issues.join('\n'))
    process.exitCode = 1
  } else {
    process.stdout.write(
      '通过 ' +
        origin +
        '，已检查 ' +
        expected.length +
        ' 个公开页面、地图、抓取规则、应用入口和 404\n',
    )
  }
} finally {
  await server?.close()
}
