export const internship = {
  period: '2025.07 — 2025.03',
  position: '某某公司 · 运营实习生',
  verified: '2025.03 — 2025.07  青禾书店 · 运营实习生',
  duty: '整理读书会留言，选出读者提问最多的书目，供下期选题会讨论。',
}

export function internshipSample(verified: boolean) {
  return [
    '林晓  lin@example.com',
    '教育背景',
    '2022.09 — 2026.06  本科 · 新闻学',
    '实习经历',
    verified
      ? internship.verified
      : internship.period + '  ' + internship.position,
    internship.duty,
  ].join('\n')
}

export const frontend = {
  job: '熟悉 React，有组件库和自动化测试经验。',
  project: '维护 React 组件库，编写脚本模拟提交空表单，自动核对报错信息。',
  rewrite: '为 React 组件库编写表单自动化测试，模拟提交空表单并核对报错信息。',
}
