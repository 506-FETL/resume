/// <reference types="vite/client" />
const selection = [
  {
    id: 'default',
    label: '默认模板',
    version: 3,
    layout: '单栏 · 居中页头',
    feature: '姓名和求职意向居中，正文以细横线分节',
    fit: '黑白单栏，不带照片。教育背景排在最前面，适合第一次找实习的同学和应届毕业生。',
    related: ['indigo-masthead', 'sky-cards'],
  },
  {
    id: 'classic-ribbon',
    label: '经典蓝金模板',
    version: 3,
    layout: '单栏 · 斜角标题',
    feature: '蓝金色标题条区分各栏，日期、公司和职位排在同一行',
    fit: '工作经历和项目经历各有独立的标题栏。适合有几年工作经验、想重点介绍代表项目的求职者。',
    related: ['indigo-masthead', 'teal-timeline'],
  },
  {
    id: 'navy-sidebar',
    label: '深蓝侧栏',
    version: 1,
    layout: '双栏 · 深色侧栏',
    feature: '左侧深蓝底白字，右侧用图标标出教育和工作经历',
    fit: '联系方式和专业技能集中在左侧，右栏留给工作和项目。适合想让招聘方先看到技术专长的开发人员和设计师。',
    related: ['color-block-timeline', 'default'],
  },
  {
    id: 'sky-cards',
    label: '浅蓝卡片',
    version: 1,
    layout: '单栏 · 分块卡片',
    feature: '浅蓝色页头下方，每段经历用浅灰底色隔开',
    fit: '每段实习或工作单独排成一张卡片。适合有几段短期实习，或同时做过多个独立项目的求职者。',
    related: ['default', 'nature-green'],
  },
  {
    id: 'playful-stickers',
    label: '卡通贴纸',
    version: 1,
    layout: '单栏 · 几何贴纸',
    feature: '黄色页头搭配蓝色星星、照片贴纸和章节编号',
    fit: '明黄和浅蓝配上贴纸风格的证件照边框，活泼醒目。适合申请插画、儿童内容和活动策划类职位。',
    related: ['nature-green', 'sky-cards'],
  },
  {
    id: 'nature-green',
    label: '自然绿意',
    version: 1,
    layout: '单栏 · 植物装饰',
    feature: '绿色插画页头，米色背景上分列白色卡片',
    fit: '叶片插画和浅色卡片让长段文字之间多了些留白。适合偏爱柔和配色的编辑、教师和内容创作者。',
    related: ['playful-stickers', 'sky-cards'],
  },
  {
    id: 'teal-timeline',
    timeline: true,
    label: '墨绿时间线',
    version: 1,
    layout: '单栏 · 独立日期列',
    feature: '墨绿页头下的日期靠左排列，圆点连接各段任职经历',
    fit: '起止年月单独排成一列。适合在同一家公司担任过多个职位，想展示晋升或转岗经历的求职者。',
    related: ['square-date-rail', 'classic-ribbon'],
  },
  {
    id: 'indigo-masthead',
    label: '靛蓝报头',
    version: 1,
    layout: '单栏 · 通栏报头',
    feature: '靛蓝色英文报头下方列出个人资料，正文用细线分节',
    fit: '个人资料分两列，工作经历通栏排版。适合联系信息较多，又想给项目描述留足篇幅的求职者。',
    related: ['default', 'classic-ribbon'],
  },
  {
    id: 'color-block-timeline',
    timeline: true,
    label: '彩块履历轴',
    version: 1,
    layout: '双栏 · 交错色块',
    feature: '个人资料在左侧，工作和项目经历以彩色卡片沿时间轴交错排列',
    fit: '每段经历都是一张独立的彩色卡片。适合按时间展示短期委托、展览和设计作品的自由职业者。',
    related: ['navy-sidebar', 'teal-timeline'],
  },
  {
    id: 'square-date-rail',
    timeline: true,
    label: '方点日期轴',
    version: 1,
    layout: '单栏 · 方形节点',
    feature: '蓝色方点连接左侧的起止日期和右侧的工作内容',
    fit: '日期和标题靠左对齐，右侧留给每段经历的细节。适合经常按项目驻场的顾问、工程师和项目经理。',
    related: ['teal-timeline', 'color-block-timeline'],
  },
]

export const featured = selection.map((item) => ({
  ...item,
  column: item.layout.startsWith('双栏') ? 'double' : 'single',
  example: item.id === 'default' ? 'graduate' : 'frontend',
  path: '/resume-templates/' + item.id,
  image: '/guides/previews/' + item.id + '-resume',
  use:
    import.meta.env?.VITE_SELF_HOST === 'true'
      ? '/template'
      : '/template?preview=' + item.id,
}))

export type Featured = (typeof featured)[number]

export function templateAlt(item: Featured) {
  return item.label + '预览，' + item.feature
}
