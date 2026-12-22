import { expect, test } from 'vitest'
import {
  areSnapshotsEqual,
  buildResumeSnapshot,
} from '../../../domain/history/build-snapshot'
import { createResumeSnapshotHash } from '../snapshot-hash'

const templateBinding = {
  source: 'official',
  templateId: 'classic',
  templateVersion: 1,
}

test('恢复必须能准确定位模板，缺失或损坏的引用不能替换为默认模板', () => {
  expect(() => buildResumeSnapshot({})).toThrow('缺少有效模板引用')

  for (const change of [
    { templateId: ' ' },
    { templateVersion: 0 },
    { source: 'unknown' },
  ]) {
    expect(() =>
      buildResumeSnapshot({
        templateBinding: { ...templateBinding, ...change },
      }),
    ).toThrow('模板引用无效')
  }
})

test('旧版栏目名可以恢复，新旧字段共存时优先现值，修改结果不影响旧快照', () => {
  const original = {
    template_binding: templateBinding,
    font: { fontFamily: 'SimSun', fontSize: 16 },
    workExperience: {
      items: [{ entryId: 'legacy', companyName: '青山', ignored: undefined }],
    },
    jobIntent: { jobIntent: '研究员' },
    job_intent: { jobIntent: '设计师' },
  }

  const snapshot = buildResumeSnapshot(original)

  expect(snapshot.templateBinding).toEqual(templateBinding)

  expect(snapshot.font).toMatchObject({
    fontFamily: 'noto-serif-sc',
    fontSize: 16,
  })

  expect(snapshot.job_intent.jobIntent).toBe('设计师')

  expect(snapshot.work_experience.items).toStrictEqual([
    { entryId: 'legacy', companyName: '青山' },
  ])

  snapshot.work_experience.items[0].companyName = '海风'
  expect(original.workExperience.items[0].companyName).toBe('青山')
})

test('快照比较和摘要忽略对象键顺序，条目换序或内容变化仍能识别', async () => {
  const first = { entryId: 'a', name: '游泳' }
  const second = { entryId: 'b', name: '长跑' }

  const snapshot = buildResumeSnapshot({
    templateBinding,
    hobbies: { hobbies: [first, second] },
  })

  const reordered = buildResumeSnapshot({
    templateBinding,
    hobbies: { hobbies: [{ name: '游泳', entryId: 'a' }, second] },
  })

  const hash = await createResumeSnapshotHash(snapshot)

  expect(areSnapshotsEqual(snapshot, reordered)).toBe(true)
  expect(await createResumeSnapshotHash(reordered)).toBe(hash)
  expect(areSnapshotsEqual(snapshot, null)).toBe(false)

  for (const hobbies of [
    [second, first],
    [first, { ...second, name: '跑步' }],
  ]) {
    const changed = buildResumeSnapshot({
      templateBinding,
      hobbies: { hobbies },
    })

    expect(areSnapshotsEqual(snapshot, changed)).toBe(false)
    expect(await createResumeSnapshotHash(changed)).not.toBe(hash)
  }
})
