// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DOMParser, DOMSerializer } from '@tiptap/pm/model'
import type { FormDataMap } from '@/modules/resume/contracts/fields'
import type { RichFieldMirrorUpdate } from '../../../contracts/rich-text'
import { createChannel } from '../../__SPEC__/realtime-channel'
import { buildFragmentKey } from '../document/fragment-key'
import { fragmentToHtml, replaceFragmentFromHtml } from '../document/seed'
import { RichTextCollabSession } from '../document/yjs-doc'
import { SupabaseYjsProvider } from '../transport/supabase-yjs-provider'
import store from '../../../store/editor-session'
import { wire } from './wire'

const workKey = buildFragmentKey('work_experience', 'items.0.workInfo', 'w')
const selfKey = 'self_evaluation.content'
const get = store.getState

const read = (s: RichTextCollabSession, key: string) =>
  fragmentToHtml(s.getFieldFragment(key), s.schema)

const write = (s: RichTextCollabSession, key: string, html: string) =>
  replaceFragmentFromHtml(s.getFieldFragment(key), html, s.schema)

function setup() {
  const hostRoom = createChannel()
  const guestRoom = createChannel()
  const guest = new RichTextCollabSession()

  const provider = new SupabaseYjsProvider(
    wire(guestRoom),
    guest.doc,
    guest.awareness,
  )

  const data = {
    work_experience: { items: [] },
    self_evaluation: { content: '<p>原文</p>' },
  } as unknown as FormDataMap

  const mirror = vi.fn((updates: RichFieldMirrorUpdate[]) => {
    for (const update of updates) {
      if (update.sectionKey === 'self_evaluation') {
        data.self_evaluation.content = update.html
        continue
      }

      const item = data.work_experience.items.find(
        (row) => row.entryId === update.entryId,
      )

      if (item) item.workInfo = update.html
    }
  })

  const readSeed = vi.fn(() => data)

  const start = (seed = true) =>
    get().start({
      inbox: wire(hostRoom),
      resumeId: 'cv',
      sessionId: 'invitation',
      role: 'host',
      userName: '房主',
      color: '#111',
      readSeed,
      onHostMirror: mirror,
      seed,
    })

  const attach = () => {
    hostRoom.send.mockImplementation((data) => guestRoom.emit(data.event, data))
    guestRoom.send.mockImplementation((data) => hostRoom.emit(data.event, data))
    provider.connect()
  }

  const connect = () => {
    attach()
    guestRoom.status()
    hostRoom.status()
  }

  function structure(html?: string) {
    const before = data.work_experience

    data.work_experience = {
      items: html === undefined ? [] : [{ entryId: 'w', workInfo: html }],
    } as FormDataMap['work_experience']

    get().syncExternalSection(
      'cv',
      'work_experience',
      before,
      data.work_experience,
    )
  }

  return {
    data,
    readSeed,
    mirror,
    start,
    connect,
    structure,
    guest,
    close() {
      provider.destroy()
      guest.destroy()
    },
  }
}

let room: ReturnType<typeof setup>

beforeEach(() => {
  vi.useFakeTimers()
  room = setup()
})

afterEach(() => {
  get().stop({ skipFlush: true })
  room.close()
  vi.clearAllMocks()
  vi.useRealTimers()
})

it.each(['', '<p>结构中的旧副本</p>'])(
  '新经历的正文先到，表单稍后收到结构时仍能补镜像，初始 HTML 为 %s',
  async (html) => {
    await room.start()
    room.connect()
    write(room.guest, workKey, '<p>先到的新正文</p>')
    await vi.advanceTimersByTimeAsync(1600)
    expect(room.mirror).not.toHaveBeenCalled()
    room.structure(html)
    await vi.advanceTimersByTimeAsync(300)
    expect(read(room.guest, workKey)).toBe('<p>先到的新正文</p>')

    expect(room.data.work_experience.items[0].workInfo).toBe(
      '<p>先到的新正文</p>',
    )

    expect(room.mirror).toHaveBeenCalledTimes(1)
  },
)

it('同一协作会话写入和读取多个富文本字段使用同一份 Schema', () => {
  const parser = vi.spyOn(DOMParser, 'fromSchema')
  const serializer = vi.spyOn(DOMSerializer, 'fromSchema')

  try {
    write(room.guest, selfKey, '<p>自评</p>')
    write(room.guest, workKey, '<p><strong>经历</strong></p>')
    expect(read(room.guest, workKey)).toBe('<p><strong>经历</strong></p>')
    expect(parser.mock.calls[1][0]).toBe(parser.mock.calls[0][0])
    expect(serializer.mock.calls[0][0]).toBe(parser.mock.calls[0][0])
  } finally {
    parser.mockRestore()
    serializer.mockRestore()
  }
})

it('未匹配的经历不会反复扫描或阻塞其他编辑，结构到达后再写回', async () => {
  await room.start()
  room.connect()
  write(room.guest, workKey, '<p>先到的正文</p>')
  await vi.advanceTimersByTimeAsync(6000)
  expect(room.data.work_experience.items).toEqual([])

  room.readSeed.mockClear()
  get().flushMirror()
  expect(room.readSeed).not.toHaveBeenCalled()

  write(get().session!, selfKey, '<p>正常修改</p>')
  await vi.advanceTimersByTimeAsync(1600)
  expect(room.data.self_evaluation.content).toBe('<p>正常修改</p>')

  room.structure('<p>旧值</p>')
  await vi.advanceTimersByTimeAsync(300)
  expect(room.data.work_experience.items[0].workInfo).toBe('<p>先到的正文</p>')
})

it('切到后台立即写回最后一次编辑，结束协作时不重复写', async () => {
  await room.start()
  write(get().session!, selfKey, '<p>最后一笔</p>')
  get().flushMirror()
  expect(room.data.self_evaluation.content).toBe('<p>最后一笔</p>')
  get().stop()
  await vi.advanceTimersByTimeAsync(300)
  expect(room.mirror).toHaveBeenCalledTimes(1)
})
