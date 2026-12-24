import { expect, test, vi } from 'vitest'
import type { TrackerActivity } from '../../../contracts/jobs'
import { changeTimelineNotes, describeTrackerActivity } from '../activities'

const event: TrackerActivity = {
  id: 'state',
  at: '2026-02-01T12:30:00Z',
  type: 'status_change',
  from_stage: 'written',
  to_stage: 'rejected',
  label: '推进到「面试中」',
  note: '结束于：筛选中',
}

const note: TrackerActivity = {
  id: 'memo',
  at: '2026-02-02T09:00:00Z',
  type: 'note',
  label: '等待回复',
}

test('结构化活动按真实来源展示，原始事件和旧文案不改写', () => {
  const old: TrackerActivity = {
    id: 'legacy',
    at: event.at,
    type: 'status_change',
    label: '收到面试邀请',
  }

  expect(describeTrackerActivity(event)).toEqual({
    ...event,
    label: '结束流程于「已结束」',
    note: '结束于：笔试中',
  })

  expect(event.label).toBe('推进到「面试中」')
  expect(describeTrackerActivity(old)).toEqual(old)
  expect(describeTrackerActivity(note)).toEqual(note)
})

test('只有新增笔记分配编号和时间，修改和删除均按原文核对', () => {
  const stamp = vi.fn(() => ({ id: note.id, at: note.at }))

  const added = changeTimelineNotes(
    [event],
    { kind: 'add', text: ' 等待回复 ' },
    stamp,
  )

  const edited = changeTimelineNotes(
    added,
    {
      kind: 'edit',
      id: note.id,
      original: note.label,
      text: ' 明天联系 ',
    },
    stamp,
  )

  expect(added).toEqual([event, note])
  expect(edited).toEqual([event, { ...note, label: '明天联系' }])

  expect(
    changeTimelineNotes(
      edited,
      {
        kind: 'remove',
        notes: new Map([[note.id, '明天联系']]),
      },
      stamp,
    ),
  ).toEqual([event])

  expect(stamp).toHaveBeenCalledOnce()
})

test('拒绝空白、已被修改的笔记和伪装成笔记的流程事件，批删不能部分生效', () => {
  const rows = [event, note]
  const stamp = vi.fn()

  const edit = (id: string, original: string) =>
    changeTimelineNotes(
      rows,
      {
        kind: 'edit',
        id,
        original,
        text: '覆盖',
      },
      stamp,
    )

  expect(() =>
    changeTimelineNotes(rows, { kind: 'add', text: '  ' }, stamp),
  ).toThrow('请输入笔记内容')

  expect(() => edit(note.id, '旧内容')).toThrow('笔记已变化')
  expect(() => edit(event.id, event.label)).toThrow('笔记已变化')
  expect(() => edit('deleted', '已删除')).toThrow('笔记已变化')

  for (const notes of [
    new Map<string, string>(),
    new Map([[note.id, '旧内容']]),
    new Map([
      [note.id, note.label],
      [event.id, event.label],
    ]),
  ]) {
    expect(() =>
      changeTimelineNotes(rows, { kind: 'remove', notes }, stamp),
    ).toThrow('记录已变化')
  }

  expect(rows).toEqual([event, note])
  expect(stamp).not.toHaveBeenCalled()
})
