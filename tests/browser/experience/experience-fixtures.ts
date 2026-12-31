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

export const sourceRevision = '2026-12-01T09:15:00Z'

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

  const source = {
    id: sourceId,
    name,
    currentVersionId: versionId,
    kind: 'file',
    previewText: '',
    status: 'ready',
    createdAt: sourceRevision,
    updatedAt: sourceRevision,
  }

  const version = {
    id: versionId,
    sourceId,
    sourceName: name,
    fileName: name,
    fileSize: 128000,
    fileMime: null,
    createdAt: sourceRevision,
    textLength: 0,
    blockCount: 0,
    contentHash: 'test',
    extractorVersion: 1,
  }

  const requests: string[] = []
  const writes: unknown[] = []
  const sources = [source]
  const nextVersionId = '33333333-3333-4333-8333-333333333333'
  let upload: File | undefined

  await page.route('https://p0.invalid/rest/v1/**', async (route) => {
    if (route.request().url().includes('/rpc/list_experience_sources'))
      return route.fulfill({ json: { items: sources, total: sources.length } })
    if (!route.request().url().includes('/experience_sources'))
      return route.fulfill({ json: [] })

    await route.fulfill({
      json: sources,
      headers: {
        'access-control-expose-headers': 'content-range',
        'content-range': `0-${sources.length - 1}/${sources.length}`,
      },
    })
  })

  await page.route(
    'https://p0.invalid/functions/v1/experience-sources*',
    async (route) => {
      const request = route.request()

      const form = request
        .headers()
        ['content-type']?.startsWith('multipart/form-data')
        ? await new Response(new Uint8Array(request.postDataBuffer()!), {
            headers: { 'content-type': request.headers()['content-type'] },
          }).formData()
        : null

      const input = form
        ? JSON.parse(String(form.get('input')))
        : request.postDataJSON()

      requests.push(input.action)

      if (
        input.action === 'save-archive' ||
        input.action === 'replace-archive'
      ) {
        writes.push(input)

        const file = form?.get('file')

        if (!(file instanceof File)) return route.fulfill({ status: 400 })

        upload = file

        const saved =
          input.action === 'save-archive'
            ? {
                ...source,
                id: '44444444-4444-4444-8444-444444444444',
                name: input.name,
              }
            : source

        if (saved !== source) sources.unshift(saved)

        saved.currentVersionId = nextVersionId
        saved.updatedAt = '2026-12-02T09:15:00Z'

        return route.fulfill({
          json: { source: saved, versionId: nextVersionId, reused: false },
        })
      }
      if (upload && input.versionId === nextVersionId) {
        if (input.action === 'download')
          return route.fulfill({
            body: Buffer.from(await upload.arrayBuffer()),
            contentType: upload.type,
          })
        if (input.action === 'read')
          return route.fulfill({
            json: {
              source: sources[0],
              version: {
                ...version,
                id: nextVersionId,
                sourceId: sources[0].id,
                fileName: upload.name,
                fileSize: upload.size,
                fileMime: upload.type,
                createdAt: sources[0].updatedAt,
              },
              blocks: [],
              hasMore: false,
            },
          })
      }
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

      return route.fulfill({ status: 503, json: { error: '暂时无法读取原文' } })
    },
  )

  await mockView?.()
  await page.goto(link)

  const item = page.getByRole('button', { name: '打开' + name })

  if (link === '/experience') await expect(item).toBeVisible()

  return { item, name, requests, writes }
}
