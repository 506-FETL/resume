import { renderToStaticMarkup } from 'react-dom/server'
import { it, expect } from 'vitest'
import { loadHighlighter } from '../highlighter'

it('按语言别名加载并保留跨行语法状态，未知语言回退为空', async () => {
  expect(await loadHighlighter('unlisted')).toBeNull()

  const loaded = await loadHighlighter('JS')
  const head = loaded!.highlight('/* 注释')
  const tail = loaded!.highlight('注释 */\nconst n = 3', head.state)

  expect(tail.lines).toHaveLength(2)
  expect(renderToStaticMarkup(tail.lines[0])).toContain('注释')

  expect(
    (await loadHighlighter('ansi'))!.highlight('one\ntwo').lines,
  ).toHaveLength(2)

  for (const lang of [
    'json',
    'py',
    'ts',
    'yaml',
    'md',
    'sh',
    'xml',
    'html',
    'css',
    'sql',
    'java',
    'go',
    'rust',
    'cpp',
    'c',
    'php',
    'diff',
    'cs',
    'ruby',
    'swift',
    'kt',
    'jsx',
    'tsx',
  ]) {
    const lines = (await loadHighlighter(lang))!.highlight('x').lines

    expect(renderToStaticMarkup(lines)).toContain('>x<')
  }
}, 15000)
