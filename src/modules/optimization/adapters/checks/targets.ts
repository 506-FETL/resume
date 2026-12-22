import type { ORDERType } from '@/modules/resume/contracts/snapshot'
import type {
  CheckPatch,
  CheckSnapshot,
  CheckTarget,
  ResumeCheckIssue,
} from '../../domain/checks/types'
import { resumeHtmlToText } from '@/modules/import/adapters/text'
import { isCheckTermStyleChange } from '../../domain/checks/terms'

import {
  collectCheckFields as collect,
  locateTarget,
} from '../../domain/checks/targets'

export {
  checkIssueSignature,
  readCheckTarget,
  isCheckSectionVisible,
} from '../../domain/checks/targets'

export const collectCheckFields = collect.bind(null, resumeHtmlToText)

function replaceText(
  raw: string,
  targets: CheckTarget[],
  replacement: string,
): string | null {
  const rich = /<\/?[a-z][^>]*>/i.test(raw)

  if (!rich) {
    // entity 或字面 HTML 经预览解码后可能不同，此时不猜测映射。
    if (resumeHtmlToText(raw) !== raw.trim()) return null

    let next = raw

    for (const target of [...targets].sort(
      (a, b) => (b.occurrence ?? 0) - (a.occurrence ?? 0),
    )) {
      const positions = [
        ...raw.matchAll(new RegExp(escapePattern(target.quote), 'g')),
      ].map((match) => match.index)

      const position = positions[target.occurrence ?? 0]

      if (position === undefined) return null

      next =
        next.slice(0, position) +
        replacement +
        next.slice(position + target.quote.length)
    }

    return next
  }

  const document = new DOMParser().parseFromString(raw, 'text/html')

  if (document.querySelector('script,style,template')) return null

  const walker = document.createTreeWalker(document.body, 4)
  const nodes: Text[] = []

  while (walker.nextNode()) nodes.push(walker.currentNode as Text)

  const rendered = resumeHtmlToText(raw)
  const changes = new Map<Text, { start: number; length: number }[]>()

  for (const target of targets) {
    const occurrences = [
      ...rendered.matchAll(new RegExp(escapePattern(target.quote), 'g')),
    ]

    const candidates = nodes.flatMap((node) =>
      [
        ...(node.textContent ?? '').matchAll(
          new RegExp(escapePattern(target.quote), 'g'),
        ),
      ].map((match) => ({ node, start: match.index })),
    )

    // 一个出现位置跨越多个文本节点时，禁止把后续同词的位置错当成它。
    if (occurrences.length !== candidates.length) return null

    const candidate = candidates[target.occurrence ?? 0]

    if (!candidate) return null

    const entries = changes.get(candidate.node) ?? []

    entries.push({ start: candidate.start, length: target.quote.length })
    changes.set(candidate.node, entries)
  }

  changes.forEach((entries, node) => {
    let text = node.textContent ?? ''

    entries
      .sort((a, b) => b.start - a.start)
      .forEach(({ start, length }) => {
        text = text.slice(0, start) + replacement + text.slice(start + length)
      })

    node.textContent = text
  })

  return document.body.innerHTML
}

function escapePattern(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** 仅生成补丁；动作入口需先核对原文签名，并在同一同步快照上写入。 */
export function createCheckPatch(
  snapshot: CheckSnapshot,
  issue: ResumeCheckIssue,
): CheckPatch[] | null {
  if (!['term', 'spelling'].includes(issue.kind)) return null
  if (!issue.replacement?.trim() || !issue.targets.length) return null
  if (
    issue.targets.some((target) =>
      isCheckTermStyleChange(target.quote, issue.replacement!),
    )
  )
    return null
  if (/[<>&]/.test(issue.replacement)) return null
  if (
    issue.targets.some((target) =>
      /\/(?:birthMonth|(?:work|internship|project)?[Dd]uration)(?:\/|$)/.test(
        target.path,
      ),
    )
  )
    return null
  if (
    /\d/.test(issue.replacement) ||
    issue.targets.some((target) => !target.quote || /\d/.test(target.quote))
  )
    return null

  const groups = new Map<string, CheckTarget[]>()

  for (const target of issue.targets) {
    const key = JSON.stringify([target.section, target.path])
    const group = groups.get(key) ?? []

    if (
      !group.some(
        (entry) =>
          entry.quote === target.quote &&
          (entry.occurrence ?? 0) === (target.occurrence ?? 0),
      )
    )
      group.push(target)

    groups.set(key, group)
  }

  const sections = new Map<ORDERType, CheckPatch>()

  for (const targets of groups.values()) {
    const target = targets[0]
    const located = locateTarget(snapshot, target)

    if (!located) return null
    if (targets.some((entry) => entry.quote !== target.quote)) return null

    const next = replaceText(located.value, targets, issue.replacement)

    if (next === null || next === located.value) return null

    const patch = sections.get(target.section) ?? {
      section: target.section,
      before: snapshot[target.section],
      after: structuredClone(snapshot[target.section]),
    }

    let parent = patch.after as unknown as Record<string | number, unknown>

    located.keys.slice(0, -1).forEach((key) => {
      parent = parent[key] as Record<string | number, unknown>
    })

    parent[located.keys.at(-1)!] = next
    sections.set(target.section, patch)
  }

  return [...sections.values()]
}
