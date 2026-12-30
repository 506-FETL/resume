const aliases: Record<string, string> = {
  '腾讯|腾讯科技|tencent': 'tencent.com',
  '字节跳动|字节|bytedance': 'bytedance.com',
  '迈瑞|迈瑞医疗|mindray': 'mindray.com',
  '美团|meituan': 'meituan.com',
  '小米|小米集团|xiaomi': 'xiaomi.com',
  '阿里巴巴|阿里|alibaba': 'alibaba.com',
  '百度|baidu': 'baidu.com',
  '华为|huawei': 'huawei.com',
  '京东|京东集团|jd': 'jd.com',
  '网易|netease': 'netease.com',
  '快手|kuaishou': 'kuaishou.com',
  '小红书|xiaohongshu': 'xiaohongshu.com',
  '比亚迪|byd': 'byd.com',
  '大疆|大疆创新|dji': 'dji.com',
  '哔哩哔哩|bilibili': 'bilibili.com',
  '微软|microsoft': 'microsoft.com',
  '谷歌|google': 'google.com',
  '苹果|apple': 'apple.com',
  'amazon|亚马逊': 'amazon.com',
  github: 'github.com',
  notion: 'notion.so',
  figma: 'figma.com',
  openai: 'openai.com',
}

const domains = new Map(
  Object.entries(aliases).flatMap(([names, domain]) =>
    names.split('|').map((name) => [name, domain] as const),
  ),
)

export function knownDomain(company: string) {
  return domains.get(company.trim().toLowerCase())
}

export function parseDomain(input: string) {
  const value = input
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/$/, '')

  return value.length <= 253 &&
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(value)
    ? value
    : null
}
