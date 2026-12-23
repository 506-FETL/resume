// @vitest-environment jsdom
import { expect, test, vi } from 'vitest'
import { resumeHtmlToText } from '@/lib/html/resume-text'

test('普通字段直接提取文字，HTML、实体和换行仍按浏览器语义处理', () => {
  const parse = vi.spyOn(DOMParser.prototype, 'parseFromString')

  expect(resumeHtmlToText('  开发👩‍💻\n\n\n交付  ')).toBe('开发👩‍💻\n\n交付')
  expect(parse).not.toHaveBeenCalled()
  expect(resumeHtmlToText('研发 &amp; 测试')).toBe('研发 & 测试')
  expect(resumeHtmlToText('甲\r\n乙\r丙\0丁')).toBe('甲\n乙\n丙丁')

  expect(resumeHtmlToText('<p>项目<br>一</p><script>忽略</script>')).toBe(
    '项目\n一',
  )
})
