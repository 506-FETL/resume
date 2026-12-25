import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { format } from 'prettier'
import { parse, stringify } from 'yaml'
import { versionPattern } from './github-release.mjs'

const pageDir = 'src/pages/changelog/content/'
const generated = '# 由 releases/ 自动生成，请修改源文件。'

const header = `<!-- 由 releases/ 中的版本说明自动生成，请修改源文件。 -->

# GResume 版本记录

实际发布日期、标签和源码见 [GitHub Releases](https://github.com/506-FETL/resume/releases)。产品功能和使用方法见[站内更新日志](https://www.506resume.cc/changelog)。`

export function readNote(version, source) {
  assert.match(version, versionPattern)

  const parts = /^---\n([\s\S]+?)\n---\n([\s\S]+)$/.exec(
    source.replaceAll('\r\n', '\n'),
  )

  assert.ok(parts, '版本说明需要 YAML 前言和正文')

  const { date, title, tags } = parse(parts[1])
  const body = parts[2].trim()

  assert.ok(body && !/^## /m.test(body), '版本说明不能为空，分组从三级标题开始')

  const section = body
    .split(/^### /m)
    .find((group) => group.startsWith('使用体验\n'))

  if (!section) return { body }

  const text = section.slice('使用体验'.length).trim()

  assert.ok(
    text &&
      title?.trim() &&
      /^\d{4}-\d{2}-\d{2}$/.test(date) &&
      new Date(date).toISOString().slice(0, 10) === date,
    '站内更新需填写标题、日期和正文',
  )

  const metadata = stringify(
    { title, date, tags, version },
    { defaultStringType: 'QUOTE_SINGLE', defaultKeyType: 'PLAIN' },
  ).trim()

  return {
    body,
    page: { date, content: `---\n${generated}\n${metadata}\n---\n\n${text}\n` },
  }
}

async function generate(check) {
  const versions = readdirSync('releases')
    .filter((file) => file.endsWith('.md'))
    .map((name) => name.slice(0, -3))
    .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))

  assert.ok(versions.length)

  const sections = [header]
  const pages = new Map()

  for (const version of versions) {
    const { body, page } = readNote(
      version,
      readFileSync('releases/' + version + '.md', 'utf8'),
    )

    sections.push('## [' + version + ']\n\n' + body)

    if (!page) continue

    const file = pageDir + page.date + '.mdx'
    const existing = existsSync(file) ? readFileSync(file, 'utf8') : ''

    assert.ok(
      !pages.has(file) &&
        (!existing || existing.startsWith('---\n' + generated)),
      '同一天已有另一篇更新日志 ' + page.date,
    )

    pages.set(file, page.content)
  }

  // 改日期或删去“使用体验”时，不能继续展示旧文章，也不能自动删除手写内容。
  for (const name of readdirSync(pageDir)) {
    const file = pageDir + name

    if (pages.has(file) || !name.endsWith('.mdx')) continue

    assert.ok(
      !readFileSync(file, 'utf8').startsWith('---\n' + generated),
      '发现遗留的站内文章，请核对版本说明并移除失效文件 ' + file,
    )
  }

  const pkg = readFileSync('package.json', 'utf8')

  const outputs = new Map([
    ...pages,
    ['CHANGELOG.md', sections.join('\n\n')],
    [
      'package.json',
      pkg.replace(/"version": "[^"]+"/, '"version": "' + versions[0] + '"'),
    ],
  ])

  for (const [file, source] of outputs) {
    const content =
      file === 'package.json'
        ? source
        : await format(source, {
            filepath: file,
            singleQuote: true,
            semi: false,
          })

    if (existsSync(file) && readFileSync(file, 'utf8') === content) continue

    assert.ok(!check, file + ' 尚未同步，请运行 pnpm release:prepare')
    writeFileSync(file, content)
    process.stdout.write('已生成 ' + file + '\n')
  }
}

if (import.meta.main) await generate(process.argv.includes('--check'))
