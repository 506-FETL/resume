import { it, expect } from 'vitest'
import { DEFAULT_RESUME_APPEARANCE } from '@/modules/resume/contracts/schema/config/appearance'
import {
  createTemplateStyleEnvironment,
  resolveLayoutStyle,
  resolveTemplateStyle,
} from '../styles/styles'

import { template } from './minimal-definition'

it('样式按物理单位、主题色和有界数值解析，网格和折行分别布局', () => {
  const t = template()
  const env = createTemplateStyleEnvironment(t, DEFAULT_RESUME_APPEARANCE)

  expect(
    resolveTemplateStyle(
      {
        fontSize: { token: 'fontSize', factor: 2, add: 1 },
        marginTop: -300,
        lineHeight: 1.4,
        color: { token: 'accent' },
        borderTopWidth: 1,
        width: 5000,
        textAlign: 'left',
        columns: [2, 1],
        boxShadow: {
          x: 0,
          y: 1,
          blur: 2,
          spread: 3,
          color: '#112233',
          opacity: 0.5,
        },
      },
      env,
    ),
  ).toEqual({
    fontSize: DEFAULT_RESUME_APPEARANCE.font.fontSize * 2 + 1 + 'px',
    marginTop: '-256px',
    lineHeight: 1.4,
    color: '#445566',
    borderTopWidth: '1px',
    borderStyle: 'solid',
    width: '4096px',
    textAlign: 'left',
    gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 1fr)',
    boxShadow: '0px 1px 2px 3px #11223380',
  })

  expect(resolveLayoutStyle('grid').display).toBe('grid')
  expect(resolveLayoutStyle('wrap').flexWrap).toBe('wrap')
})
