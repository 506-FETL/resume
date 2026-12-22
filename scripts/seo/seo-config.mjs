import { loadEnv } from 'vite'

const env = loadEnv('production', process.cwd(), 'SEO_')

export const site = new URL(env.SEO_SITE_URL ?? 'https://www.506resume.cc/')

if (
  !['https:', 'http:'].includes(site.protocol) ||
  site.href !== site.origin + '/'
) {
  throw new Error(
    'SEO_SITE_URL 必须是站点根网址，不能包含凭证、路径、参数或锚点',
  )
}

export const noindex =
  process.env.VERCEL_ENV === 'preview' || env.SEO_NOINDEX === 'true'

const services = {
  SEO_GOOGLE_VERIFICATION: 'google-site-verification',
  SEO_BING_VERIFICATION: 'msvalidate.01',
  SEO_BAIDU_VERIFICATION: 'baidu-site-verification',
}

export const verification = []

for (const [key, name] of Object.entries(services)) {
  const value = env[key]?.trim()

  if (!value || noindex) continue
  if (!/^[a-zA-Z0-9_=-]{1,256}$/.test(value)) {
    throw new Error(key + ' 仅填写公开验证标签的 content 值')
  }

  verification.push({ name, value })
}
