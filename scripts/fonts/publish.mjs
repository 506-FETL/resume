import { fontBucket } from './storage.mjs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildFonts, directory } from './build.mjs'

const { release, files } = await buildFonts()
const ref = process.env.SUPABASE_PROJECT_REF
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
const write = process.argv.includes('--upload')

assert(/^[a-z0-9]{20}$/.test(ref ?? ''), '缺少目标项目编号')
assert(!write || key, '上传需要存储写入凭据')
assert.equal(process.argv[2], release, '请先核对本次构建的版本哈希')

const prefix = fontBucket + '/' + release + '/'
const endpoint = 'https://' + ref + '.supabase.co/storage/v1/object/'
const hash = (data) => createHash('sha256').update(data).digest('hex')
const queue = Object.entries(files)

if (process.argv.includes('--pilot')) queue.splice(1)

async function verify(file, digest) {
  const response = await fetch(endpoint + 'public/' + prefix + file, {
    headers: { Origin: 'http://localhost:4177' },
    signal: AbortSignal.timeout(20000),
  })

  if (!response.ok) {
    await response.body?.cancel()

    if (response.status === 404 || response.status === 400) return false

    throw new Error('读取失败 ' + response.status)
  }

  assert.equal(response.headers.get('access-control-allow-origin'), '*')
  assert.match(response.headers.get('content-type') ?? '', /^font\/woff2/)

  assert.equal(
    hash(Buffer.from(await response.arrayBuffer())),
    digest,
    '远端内容不一致',
  )

  return true
}

async function upload(file, data) {
  const response = await fetch(endpoint + prefix + file, {
    method: 'POST',
    headers: {
      apikey: key,
      ...(key.startsWith('eyJ') ? { authorization: 'Bearer ' + key } : {}),
      'content-type': 'font/woff2',
      'cache-control': 'max-age=31536000',
      'x-upsert': 'false',
    },
    body: data,
    signal: AbortSignal.timeout(30000),
    redirect: 'error',
  })

  await response.body?.cancel()

  if (!response.ok && response.status !== 409)
    throw new Error('新增失败 ' + response.status)
}

let completed = 0

async function worker() {
  while (queue.length) {
    const [file, { digest }] = queue.shift()

    assert(
      /^[a-z0-9-]+\.woff2$/.test(file) &&
        file.endsWith(digest.slice(0, 24) + '.woff2'),
    )

    const data = readFileSync(join(directory, 'files', file))

    assert.equal(hash(data), digest)

    for (let attempt = 1; ; attempt++) {
      try {
        if (!(await verify(file, digest))) {
          if (!write) throw new Error('远端缺少字体文件')

          await upload(file, data)

          if (!(await verify(file, digest))) throw new Error('公开读取未生效')
        }

        break
      } catch (error) {
        if (attempt === 7 || error.code === 'ERR_ASSERTION') {
          queue.length = 0

          throw new Error(file + ' ' + (error.cause?.code ?? error.message))
        }

        await new Promise((resolve) => setTimeout(resolve, attempt * 1500))
      }
    }

    if (++completed % 100 === 0) process.stdout.write(String(completed) + '\n')
  }
}

await Promise.all(Array.from({ length: 8 }, worker))
process.stdout.write(release + ' ' + completed + ' 个字体文件已逐个校验\n')
