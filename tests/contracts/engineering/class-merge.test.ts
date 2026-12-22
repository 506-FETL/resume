import { getDefaultConfig, twMerge } from 'tailwind-merge'
import { expect, test } from 'vitest'
import { compileClassRules } from '../../../scripts/vite/compile-class-rules'
import { createClassMerger } from '@/lib/styles/merge-classes'

test('生产环境的样式合并与默认规则一致，包括静态类、动态值、负数和变体', () => {
  const rules = compileClassRules()
  const merge = createClassMerger(JSON.parse(JSON.stringify(rules)))
  const inputs = new Set(Object.keys(rules.literals))

  for (const prefix of Object.keys(rules.patterns)) {
    for (const value of [
      '0',
      '2',
      '2.5',
      '3/4',
      'xl',
      '4xl',
      'auto',
      'red-400',
      'primary/20',
      '[2px]',
      '[length:12px]',
      '[color:var(--fg)]',
      '(--spacing)',
      '[url(a-b)]',
      'inherit',
      '',
    ])
      inputs.add(prefix + '-' + value)
  }

  expect(rules.groups.split(' ')).toEqual(
    Object.keys(getDefaultConfig().classGroups),
  )

  expect(inputs.size).toBeGreaterThan(2000)

  const all = Array.from(inputs)

  for (let i = 0; i < all.length; i += 80) {
    const part = all.slice(i, i + 80)
    const combined = part.concat(part.slice().reverse()).join(' ')

    expect(merge(combined)).toBe(twMerge(combined))

    expect(
      merge(part.map((token) => 'sm:hover:' + token + '!').join(' ')),
    ).toBe(twMerge(part.map((token) => 'sm:hover:' + token + '!').join(' ')))
  }

  const corpus = all.join(' ')

  expect(merge(corpus)).toBe(twMerge(corpus))
  expect(merge(all.reverse().join(' '))).toBe(twMerge(all.join(' ')))

  for (const list of [
    'leading-8 text-sm/4 text-lg/6',
    'text-xs! text-sm !text-base !text-xl',
    '-mx-4 -m-2 px-2 py-1 p-4',
    'sm:hover:h-4 hover:sm:h-5 dark:sm:hover:h-2',
    'bg-black/20 bg-[url(/abc.png)] bg-primary/30',
    'bg-red-500 [color:red] [color:var(--a)] text-gray-500',
    '[@media(max-height:500px)]:h-10 [@media(max-height:500px)]:h-9',
    'w-1/3 w-[calc(50%-2rem)] -translate-y-1/2 translate-y-2',
    'toString constructor 1 371 __proto__ --font-semibold unknown unknown',
    'divide-x-2 divide-x-4 rounded-b-lg rounded-t-2xl rounded-none',
    'data-[state=open]:block data-[state=open]:flex data-[state=open]:hidden',
    'text-(length:--sz) text-sm/5 font-bold font-[family-name:--name]',
  ])
    expect(merge(list)).toBe(twMerge(list))
})
