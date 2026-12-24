import { randomUUID } from 'node:crypto'
import * as Automerge from '@automerge/automerge'
import { test } from '../../support/playwright/test'
import { exercisePeers } from '../fixtures/peers/actions'

test('两个浏览器分别重排和离线编辑，合并重开后删除与编辑仍作用于原经历', async ({
  page,
  baseURL,
  browser,
}) => {
  const guest = await browser.newPage()

  const doc = Automerge.from({
    _metadata: { resumeId: randomUUID() },
    work_experience: {
      items: ['青山公司', '海风研究院'].map((companyName) => ({
        companyName,
        entryId: randomUUID(),
        position: '工程师',
        workInfo: '',
        workDuration: ['', ''],
      })),
    },
  })

  try {
    await exercisePeers(page, guest, baseURL!, Array.from(Automerge.save(doc)))
  } finally {
    await guest.close()
  }
})
