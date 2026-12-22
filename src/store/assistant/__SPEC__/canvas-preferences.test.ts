// @vitest-environment jsdom
import { beforeEach, expect, it } from 'vitest'
import { readAssistantCanvasPreferences } from '../preferences/canvas-preferences'
import {
  ASSISTANT_CANVAS_STORAGE_KEY,
  ASSISTANT_CANVAS_WIDTH_STORAGE_KEY,
  CANVAS_MAX_WIDTH,
} from '../preferences/preferences'

beforeEach(() => localStorage.clear())

it('无偏好时先显示输入，选中内容后再打开画布', () => {
  expect(readAssistantCanvasPreferences()).toMatchObject({
    open: false,
    autoOpen: true,
  })
})

it('记住用户明确关闭的选择', () => {
  localStorage.setItem(ASSISTANT_CANVAS_STORAGE_KEY, 'false')

  expect(readAssistantCanvasPreferences()).toMatchObject({
    open: false,
    autoOpen: false,
  })
})

it('恢复用户主动打开的画布，宽度限制在有效范围', () => {
  localStorage.setItem(ASSISTANT_CANVAS_STORAGE_KEY, 'true')
  localStorage.setItem(ASSISTANT_CANVAS_WIDTH_STORAGE_KEY, '50000')

  expect(readAssistantCanvasPreferences()).toEqual({
    open: true,
    autoOpen: true,
    width: CANVAS_MAX_WIDTH,
  })
})
