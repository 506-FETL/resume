import { LOGIN_METHODS } from './const'

const profileDate = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
})

export function formatProfileDate(value?: string) {
  if (!value) return '未知'

  const date = new Date(value)

  return Number.isNaN(date.getTime()) ? '未知' : profileDate.format(date)
}

export function getLoginMethod(provider?: string) {
  if (!provider) return '未知'

  return Object.hasOwn(LOGIN_METHODS, provider)
    ? LOGIN_METHODS[provider]
    : provider
}

function systemName(ua: string) {
  if (/iPad/.test(ua)) return 'iPadOS'
  if (/iPhone|iPod/.test(ua)) return 'iOS'
  if (/Android/.test(ua)) return 'Android'
  if (/Windows/.test(ua)) return 'Windows'
  if (/Mac/.test(ua)) return 'macOS'
  if (/CrOS/.test(ua)) return 'ChromeOS'
  if (/Linux/.test(ua)) return 'Linux'

  return '未知系统'
}

function browserName(ua: string) {
  if (/Edg(?:A|iOS|e)?\//.test(ua)) return 'Edge'
  if (/Firefox|FxiOS/.test(ua)) return 'Firefox'
  if (/Chrome|CriOS/.test(ua)) return 'Chrome'
  if (/Safari/.test(ua)) return 'Safari'

  return '其他浏览器'
}

export function getDeviceInfo(ua: string) {
  return {
    mobile: /Android|iPad|iPhone|iPod/.test(ua),
    name: [systemName(ua), browserName(ua)].join(' · '),
  }
}
