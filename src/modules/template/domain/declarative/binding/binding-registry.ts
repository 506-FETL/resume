import type { ContentField } from '@/modules/template/contracts/content'
import type {
  Binding,
  FieldBinding,
  ListBinding,
  RenderScope,
  RichTextBinding,
} from '@/modules/template/contracts/definition'
import { PROFICIENCY_PERCENTAGE_MAP } from '@/modules/resume/contracts/schema/form/qualifications/skillSpecialty'

type Read<T> = (scope: RenderScope) => T

export function isContentField(value: unknown): value is ContentField {
  return Boolean(
    value &&
    typeof value === 'object' &&
    'nodeKey' in value &&
    'fieldKey' in value,
  )
}

function itemField({ item }: RenderScope): ContentField | undefined {
  return isContentField(item)
    ? item
    : item && 'field' in item
      ? item.field
      : undefined
}

export const fieldBindings = {
  'profile.name': (scope) => scope.profile?.name,
  'profile.workYears': (scope) => scope.profile?.workYears,
  item: (scope) => (isContentField(scope.item) ? scope.item : undefined),
  'item.field': (scope) =>
    scope.item && 'field' in scope.item ? scope.item.field : undefined,
  'item.title': (scope) =>
    scope.item && 'title' in scope.item ? scope.item.title : undefined,
  'item.subtitle': (scope) =>
    scope.item && 'subtitle' in scope.item ? scope.item.subtitle : undefined,
  'item.duration': (scope) =>
    scope.item && 'duration' in scope.item ? scope.item.duration : undefined,
} satisfies Record<FieldBinding, Read<ContentField | undefined>>

export const richTextBindings = {
  'block.richText': (scope) =>
    scope.block?.kind === 'richText' ? scope.block : undefined,
  'item.description': (scope) =>
    scope.item && 'description' in scope.item
      ? scope.item.description
      : undefined,
} satisfies Record<
  RichTextBinding,
  Read<{ field: ContentField; html: string } | undefined>
>

export const listBindings = {
  'profile.fields': (scope) => scope.profile?.fields ?? [],
  'profile.jobIntent': (scope) => scope.profile?.jobIntent ?? [],
  'profile.meta': (scope) => scope.profile?.meta ?? [],
  'profile.contact': (scope) => scope.profile?.contact ?? [],
  'block.items': (scope) =>
    scope.block && 'items' in scope.block ? scope.block.items : [],
} satisfies Record<ListBinding, Read<NonNullable<RenderScope['item']>[]>>

export const bindingRegistry = {
  ...fieldBindings,
  ...richTextBindings,
  ...listBindings,
  'profile.photo': (scope) => scope.profile?.photo,
  profile: (scope) => scope.profile,
  sections: (scope) => scope.sections,
  'section.key': (scope) => scope.section?.key,
  'section.title': (scope) => scope.section?.title,
  'section.index': (scope) =>
    scope.sectionIndex === undefined ? undefined : scope.sectionIndex + 1,
  'item.index': (scope) =>
    scope.itemIndex === undefined ? undefined : scope.itemIndex + 1,
  'item.parity': (scope) =>
    scope.itemIndex === undefined
      ? undefined
      : scope.itemIndex % 2 === 0
        ? 'odd'
        : 'even',
  'item.first': (scope) => scope.itemIndex === 0,
  'item.last': (scope) =>
    scope.itemIndex !== undefined &&
    scope.itemIndex === (scope.itemCount ?? 0) - 1,
  'item.fieldKey': (scope) => itemField(scope)?.fieldKey,
  'item.label': (scope) => itemField(scope)?.label,
  'item.percentage': (scope) =>
    scope.item && 'proficiencyLevel' in scope.item
      ? PROFICIENCY_PERCENTAGE_MAP[scope.item.proficiencyLevel]
      : undefined,
  'item.proficiency': (scope) =>
    scope.item && 'proficiencyLevel' in scope.item
      ? scope.item.proficiencyLevel
      : undefined,
  'item.displayType': (scope) =>
    scope.item && 'displayType' in scope.item
      ? scope.item.displayType
      : undefined,
} satisfies Record<Binding, Read<unknown>>
