import type { Featured } from './featured'

type Observation = {
  version: number
  pages: number
  lines: number
  finding: string
  detail?: string
  selection?: string
  extraction?: string
}

export const standard = '姓名、邮箱、学校、实习、社团、项目、技能、自评'

const results: Record<string, Observation> = {
  default: {
    version: 3,
    pages: 1,
    lines: 1,
    finding: '联系方式在教育经历前，项目在技能前。',
    detail:
      '投校招时，担心长邮箱会换行？这份应届生简历里，47 个字符的邮箱和手机号排在同一行。用 PDFKit 全选，先读到姓名和邮箱，再读到学校。在项目末尾加了九段测试文字后，“自我评价”的标题留在页底，正文到了第二页。',
  },
  'classic-ribbon': {
    version: 3,
    pages: 2,
    lines: 2,
    finding: '“自我评价”的标题在第一页，正文在第二页。',
  },
  'navy-sidebar': {
    version: 1,
    pages: 1,
    lines: 3,
    finding: '全选时先读到邮箱和技能，再读到姓名。另一种方法先读到姓名。',
    detail:
      '想把技术栈放在左边？这份应届生简历里的长邮箱占了三行。用 PDFKit 全选，邮箱和技能出现在姓名前。在项目末尾加了十段测试文字后，只有自我评价的最后一行挤到了第二页。',
    selection: '邮箱、技能、姓名、学校、实习、社团、项目、自评',
    extraction: '姓名、邮箱、技能、学校、实习、社团、项目、自评',
  },
  'sky-cards': {
    version: 1,
    pages: 2,
    lines: 1,
    finding: '正文都在第一页，第二页空白。删掉自评的最后一句后只剩一页。',
  },
  'playful-stickers': {
    version: 1,
    pages: 2,
    lines: 2,
    finding: '编号 07 和自我评价一起排到了第二页。',
  },
  'nature-green': {
    version: 1,
    pages: 2,
    lines: 2,
    finding: '技能说明留在第一页，React 和 Git 的熟练度排到了第二页。',
  },
  'teal-timeline': {
    version: 1,
    pages: 1,
    lines: 2,
    finding: '全选时姓名在邮箱前。换一种方法提取，邮箱排到了姓名前。',
    extraction: '邮箱、姓名、学校、实习、社团、项目、技能、自评',
  },
  'indigo-masthead': {
    version: 1,
    pages: 2,
    lines: 2,
    finding: '自我评价整段在第二页，邮箱末尾的 om 单独占了一行。',
  },
  'color-block-timeline': {
    version: 1,
    pages: 1,
    lines: 2,
    finding: '全选时先读到学校，再读到实习单位。换一种方法提取，顺序相反。',
    selection: '姓名、邮箱、学校、技能、实习、社团、项目、自评',
    extraction: '姓名、邮箱、实习、学校、技能、社团、项目、自评',
  },
  'square-date-rail': {
    version: 1,
    pages: 1,
    lines: 2,
    finding: '邮箱最后一个字母 m 单独占了一行。复制后记得核对结尾。',
  },
}

export function observation(item: Featured) {
  const result = results[item.id]

  if (result?.version !== item.version)
    throw new Error('请先重新核验模板导出结果 ' + item.id)

  return result
}

export const studyHeading = '同一份简历，换十套模板会怎样？'
