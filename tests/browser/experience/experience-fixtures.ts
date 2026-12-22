import { expect, type Page } from '@playwright/test'
import { Document, Packer, Paragraph, TextRun, PageBreak } from 'docx'
import { PDFDocument, rgb } from 'pdf-lib'
import { setupNetwork } from '../../support/playwright/network'
import { signIn } from '../../support/playwright/auth'

async function word() {
  const children = ['项目复盘', '需求调研', '交付与验收'].flatMap(
    (title, index) => [
      ...(index ? [new Paragraph({ children: [new PageBreak()] })] : []),
      new Paragraph({
        children: [
          new TextRun({
            text: '设计团队    /    2026',
            color: '3864a1',
            size: 24,
          }),
        ],
        spacing: { after: 480 },
      }),
      new Paragraph({
        children: [new TextRun({ text: title, size: 48, bold: true })],
        spacing: { after: 280 },
      }),
      new Paragraph({
        text: '第 ' + (index + 1) + ' 页',
        spacing: { after: 320 },
      }),
      new Paragraph({
        text: '本次项目围绕用户访谈、原型测试和交付验收展开。以下记录了团队的工作分工和阶段成果。',
        spacing: { line: 400 },
      }),
    ],
  )

  return Packer.toBuffer(new Document({ sections: [{ children }] }))
}

async function pdf() {
  const doc = await PDFDocument.create()

  for (let index = 1; index <= 12; index++) {
    const page = doc.addPage([480, 680])

    page.drawText('Portfolio ' + index, {
      x: 50,
      y: 590,
      size: 28,
      color: rgb(0.18, 0.34, 0.62),
    })
  }

  return Buffer.from(await doc.save())
}

export const sourceId = '11111111-1111-4111-8111-111111111111'

export const versionId = '22222222-2222-4222-8222-222222222222'

export async function openArchive(
  page: Page,
  baseURL?: string,
  extension = 'docx',
  link = '/experience',
  mockView?: () => Promise<void>,
) {
  await setupNetwork(page, baseURL)
  await signIn(page)

  const name = '年度项目复盘与工作记录.' + extension
  const now = '2026-12-01T09:15:00Z'

  const source = {
    id: sourceId,
    name,
    currentVersionId: versionId,
    kind: 'file',
    previewText: '',
    status: 'ready',
    createdAt: now,
    updatedAt: now,
  }

  const version = {
    id: versionId,
    sourceId,
    sourceName: name,
    fileName: name,
    fileSize: 128000,
    fileMime: null,
    createdAt: now,
    textLength: 0,
    blockCount: 0,
    contentHash: 'test',
    extractorVersion: 1,
  }

  const requests: string[] = []

  await page.route('https://p0.invalid/rest/v1/**', async (route) => {
    if (!route.request().url().includes('/experience_sources'))
      return route.fulfill({ json: [] })

    await route.fulfill({
      json: [source],
      headers: {
        'access-control-expose-headers': 'content-range',
        'content-range': '0-0/1',
      },
    })
  })

  await page.route(
    'https://p0.invalid/functions/v1/experience-sources*',
    async (route) => {
      const body = route.request().postData() ?? ''

      const input = JSON.parse(
        body.slice(body.indexOf('{'), body.indexOf('\r\n', body.indexOf('{'))),
      )

      requests.push(input.action)

      if (input.action === 'read')
        return route.fulfill({
          json: { source, version, blocks: [], hasMore: false },
        })
      if (input.action === 'download')
        return route.fulfill({
          body:
            extension === 'pdf'
              ? await pdf()
              : extension === 'csv'
                ? Buffer.from(
                    Array.from(
                      { length: 235 },
                      (_, index) => 'record-' + index + ',time',
                    ).join('\n'),
                  )
                : await word(),
          contentType: 'application/octet-stream',
        })
      if (input.action === 'save')
        return route.fulfill({ json: { source, versionId, reused: false } })

      return route.fulfill({ status: 503, json: { error: '暂时无法读取原文' } })
    },
  )

  await mockView?.()
  await page.goto(link)

  const item = page.getByRole('button', { name: '打开' + name })

  if (link === '/experience') await expect(item).toBeVisible()

  return { item, name, requests }
}
