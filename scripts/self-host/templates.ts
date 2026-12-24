import type {
  TemplateDefinition,
  TemplateNode,
} from '../../src/modules/template/contracts/definition'

const token = (
  name:
    | 'boldWeight'
    | 'nameSize'
    | 'entrySpacing'
    | 'sectionSpacing'
    | 'fontSize',
) => ({ token: name })

function profileList(id: 'contact' | 'meta' | 'jobIntent'): TemplateNode {
  return {
    type: 'repeat',
    id,
    source: `profile.${id}`,
    layout: 'wrap',
    style: 'line',
    children: [
      {
        id: id + 'Value',
        type: 'field',
        binding: 'item',
        showLabel: id !== 'contact',
      },
    ],
  }
}

function starter(ribbon: boolean): TemplateDefinition {
  const primary = ribbon ? '#155E75' : '#19283D'

  return {
    schemaVersion: 3,
    templateId: ribbon ? 'classic-ribbon' : 'default',
    version: 20261224,
    renderContract: 'declarative-page@1',
    page: {
      fullBleed: false,
      gap: 0,
      regions: [{ id: 'main', width: 100, sections: 'remaining' }],
    },
    capabilities: [],
    document: [
      {
        id: 'profile',
        type: 'box',
        sectionTarget: 'basics',
        layout: 'row',
        style: 'header',
        children: [
          {
            id: 'identity',
            type: 'box',
            layout: 'stack',
            style: 'identity',
            children: [
              {
                id: 'name',
                type: 'field',
                binding: 'profile.name',
                style: 'name',
              },
              profileList('contact'),
              {
                id: 'years',
                type: 'field',
                binding: 'profile.workYears',
                showLabel: true,
              },
              profileList('meta'),
              profileList('jobIntent'),
            ],
          },
          { id: 'photo', type: 'photo', style: 'photo' },
        ],
      },
      { id: 'sections', type: 'sections' },
    ],
    section: [
      {
        id: 'heading',
        type: 'box',
        layout: 'stack',
        style: 'heading',
        keepWithNext: true,
        children: [{ id: 'label', type: 'text', binding: 'section.title' }],
      },
      { id: 'blocks', type: 'blocks' },
    ],
    contentByKind: {
      experience: [
        {
          id: 'experience',
          type: 'repeat',
          source: 'block.items',
          layout: 'stack',
          style: 'entries',
          children: [
            {
              id: 'summary',
              type: 'box',
              layout: 'wrap',
              style: 'line',
              keepWithNext: true,
              children: [
                {
                  id: 'title',
                  type: 'field',
                  binding: 'item.title',
                  style: 'title',
                },
                { id: 'subtitle', type: 'field', binding: 'item.subtitle' },
                {
                  id: 'duration',
                  type: 'field',
                  binding: 'item.duration',
                  style: 'date',
                },
              ],
            },
            { id: 'detail', type: 'richText', binding: 'item.description' },
          ],
        },
      ],
      skills: [
        {
          id: 'skills',
          type: 'repeat',
          source: 'block.items',
          layout: 'wrap',
          style: 'line',
          children: [{ id: 'skill', type: 'field', binding: 'item.field' }],
        },
      ],
      fieldList: [
        {
          id: 'fields',
          type: 'repeat',
          source: 'block.items',
          layout: 'stack',
          children: [
            { id: 'value', type: 'field', binding: 'item', showLabel: true },
          ],
        },
      ],
      tagList: [
        {
          id: 'tags',
          type: 'repeat',
          source: 'block.items',
          layout: 'wrap',
          style: 'line',
          children: [{ id: 'tag', type: 'field', binding: 'item' }],
        },
      ],
      richText: [
        { id: 'description', type: 'richText', binding: 'block.richText' },
      ],
    },
    styles: {
      header: {
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 16,
        marginBottom: token('sectionSpacing'),
      },
      identity: { flexGrow: 1, gap: 3 },
      photo: { width: 80, height: 106, borderRadius: 4 },
      name: {
        fontSize: token('nameSize'),
        fontWeight: token('boldWeight'),
        color: { token: 'primary' },
      },
      line: { columnGap: 14, rowGap: 4, alignItems: 'baseline' },
      heading: {
        fontSize: { token: 'fontSize', factor: 1.16 },
        fontWeight: token('boldWeight'),
        color: { token: 'primary' },
        borderColor: { token: 'primary' },
        marginBottom: 7,
        ...(ribbon
          ? {
              backgroundColor: '#ECF7F8',
              borderLeftWidth: 4,
              paddingLeft: 10,
              paddingTop: 3,
              paddingBottom: 3,
            }
          : { borderBottomWidth: 1, paddingBottom: 3 }),
      },
      entries: { gap: token('entrySpacing') },
      title: { fontWeight: token('boldWeight') },
      date: { color: { token: 'secondary' }, flexGrow: 1, textAlign: 'right' },
    },
    tokens: { primary, accent: ribbon ? '#07867B' : '#395B8C' },
    assets: [],
    appearanceDefaults: {
      theme: { theme: 'default' },
      font: { fontFamily: 'noto-sans-sc', fontSize: 14 },
      spacing: { sectionSpacing: 17, lineHeight: 1.6, pageMargin: 36 },
    },
  }
}

export const templates = [starter(false), starter(true)]
