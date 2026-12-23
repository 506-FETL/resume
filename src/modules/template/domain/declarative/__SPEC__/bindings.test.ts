import { it, expect } from 'vitest'
import type {
  RenderScope,
  TemplateDefinition,
} from '@/modules/template/contracts/definition'
import {
  resolveBinding as read,
  resolveField,
  resolveRichText,
  resolveList,
  conditionMatches,
  resolveText,
  itemIdentity,
} from '../binding/bindings'
import { completeProfileFields } from '../binding/complete-profile-fields'

const field = (key: string, text = key) => ({
  entryId: 'whole',
  fieldKey: key,
  nodeKey: 'basics/' + key,
  label: key,
  text,
  sectionKey: 'basics' as const,
})

const name = field('name'),
  phone = field('phone'),
  email = field('email'),
  blank = field('gender', ' ')

const profile = {
  name,
  workYears: field('workYears'),
  photo: null,
  fields: [name, phone, email, blank],
  meta: [blank],
  contact: [phone, email],
  jobIntent: [field('jobIntent')],
}

it('按模板选择与排序可见字段，不改变原顺序，漏选信息补入可展示条目的区域', () => {
  const scope = { profile, item: phone }

  expect(
    resolveList(
      'profile.fields',
      scope,
      ['email'],
      ['email', 'phone', 'gender'],
    ),
  ).toEqual([email, phone])

  expect(read('profile.fields', scope)).toEqual([name, phone, email])
  expect(read('profile.name', scope)).toBe(name)
  expect(read('profile.workYears', scope)).toBe(profile.workYears)
  expect(read('profile.photo', scope)).toBeNull()
  expect(read('profile.contact', scope)).toEqual(profile.contact)
  expect(read('profile.jobIntent', scope)).toEqual(profile.jobIntent)
  expect(read('profile.meta', scope)).toEqual([])
  expect(read('profile', scope)).toBe(profile)
  expect(read('item.label', scope)).toBe('phone')
  expect(itemIdentity(phone)).toBe(phone.nodeKey)

  const definition = {
    page: { regions: [{ id: 'main', sections: 'remaining' }] },
    document: [
      { type: 'field', binding: 'profile.name' },
      {
        type: 'repeat',
        id: 'details',
        source: 'profile.fields',
        fieldKeys: ['phone'],
        children: [
          { type: 'box', children: [{ type: 'field', binding: 'item' }] },
        ],
      },
    ],
  } as TemplateDefinition

  expect(
    completeProfileFields(definition, { profile, sections: [] }).get(
      'main/details',
    ),
  ).toEqual([email])
})

it('经历过滤空条目，奇偶和页内序号按展示顺序，保留正文绑定', () => {
  const item = {
    entryId: 'a',
    title: name,
    subtitle: phone,
    duration: email,
    description: { field: phone, html: '<p>内容</p>' },
  }

  const scope: RenderScope = {
    item,
    itemIndex: 1,
    itemCount: 2,
    sectionIndex: 0,
    section: { key: 'work_experience', title: '工作', blocks: [] },
    block: { kind: 'experience', items: [{ entryId: 'empty' }, item] },
  }

  expect(resolveList('block.items', scope)).toEqual([item])
  expect(itemIdentity(item)).toBe('a')
  expect(resolveField('item.title', scope)).toBe(name)
  expect(resolveField('item.subtitle', scope)).toBe(phone)
  expect(resolveField('item.duration', scope)).toBe(email)
  expect(resolveRichText('item.description', scope)).toEqual(item.description)
  expect(read('section.title', scope)).toBe('工作')
  expect(read('section.key', scope)).toBe('work_experience')
  expect(read('section.index', scope)).toBe(1)
  expect(read('item.first', scope)).toBe(false)
  expect(read('item.last', scope)).toBe(true)

  expect(
    conditionMatches(
      { binding: 'item.parity', operator: 'equals', value: 'even' },
      scope,
    ),
  ).toBe(true)

  expect(
    resolveText(
      { type: 'text', id: 'number', binding: 'item.index', format: 'pad2' },
      scope,
    ),
  ).toBe('02')

  expect(
    conditionMatches(
      { binding: 'item.description', operator: 'present' },
      scope,
    ),
  ).toBe(true)

  expect(
    conditionMatches(
      { binding: 'sections', operator: 'present' },
      { sections: [] },
    ),
  ).toBe(false)
})

it('技能百分比来自熟练程度，隐藏无正文的技能项', () => {
  const skill = {
    field: name,
    proficiencyLevel: '熟练' as const,
    displayType: 'percentage' as const,
  }

  const scope: RenderScope = {
    item: skill,
    block: { kind: 'skills', items: [skill, { ...skill, field: blank }] },
  }

  expect(resolveList('block.items', scope)).toEqual([skill])
  expect(read('item.field', scope)).toBe(name)
  expect(read('item.fieldKey', scope)).toBe('name')
  expect(itemIdentity(skill)).toBe(name.nodeKey)
  expect(read('item.percentage', scope)).toBe(80)
  expect(read('item.proficiency', scope)).toBe('熟练')
  expect(read('item.displayType', scope)).toBe('percentage')
  expect(resolveRichText('block.richText', scope)).toBeUndefined()
})
