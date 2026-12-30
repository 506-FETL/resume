import assert from 'node:assert/strict'
import {
  appendFileSync,
  existsSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs'
import { parseEnv } from 'node:util'
import { setTimeout as wait } from 'node:timers/promises'
import { fontBucket } from '../fonts/storage.mjs'
import { request, marker, verifySite } from './verify-http.mjs'
import { checkMain, git } from './git.mjs'

export const domains = [
  'www.506resume.cc',
  '506resume.cc',
  '506resume.vercel.app',
]

export function validateProject(project, org, id) {
  assert(
    project.id === id &&
      project.accountId === org &&
      project.autoAssignCustomDomains === false &&
      project.nodeVersion === '24.x' &&
      project.ssoProtection?.deploymentType === 'all_except_custom_domains',
    '项目、Node、访问保护或自动域名分配设置不符',
  )
}

export function checkCandidate(deployment, project, sha) {
  assert(
    deployment.projectId === project &&
      deployment.target === 'production' &&
      deployment.readyState === 'READY' &&
      deployment.meta?.releaseSha === sha &&
      /^dpl_[a-zA-Z0-9]+$/.test(deployment.id) &&
      /^[a-z0-9-]+\.vercel\.app$/.test(deployment.url),
    '候选产物的项目、提交或状态不符',
  )
}

export async function verifyProductionConfig(
  config,
  projectRef,
  get = request,
) {
  const url = 'https://' + projectRef + '.supabase.co'
  const key = config.VITE_SUPABASE_PUBLISHABLE_KEY

  assert(
    /^[a-z]{20}$/.test(projectRef) &&
      config.VITE_SUPABASE_URL === url &&
      /^sb_publishable_[A-Za-z0-9_-]+$/.test(key),
    'Vercel Production 的 Supabase 地址或公开密钥不符',
  )

  // 先固定项目，再用公开接口核实密钥，绝不向配置中任意地址发请求。
  await get(url + '/auth/v1/settings', { headers: { apikey: key } })

  return { url, key }
}

const env = process.env

const {
  VERCEL_ORG_ID: org,
  VERCEL_PROJECT_ID: id,
  GITHUB_SHA: sha,
  DEPLOYMENT_ID: target,
} = env

const output = (name, value) =>
  appendFileSync(env.GITHUB_OUTPUT, name + '=' + value + '\n')

const config = () =>
  parseEnv(readFileSync('.vercel/.env.production.local', 'utf8'))

async function get(path) {
  assert(id && org && env.VERCEL_TOKEN, '缺少 Vercel 配置')

  const url =
    'https://api.vercel.com/' + path + '?teamId=' + encodeURIComponent(org)

  const response = await request(url, {
    headers: { authorization: 'Bearer ' + env.VERCEL_TOKEN },
  })

  return response.json()
}

async function deployment(key) {
  const item = await get('v13/deployments/' + encodeURIComponent(key))

  assert(
    item.projectId === id &&
      item.target === 'production' &&
      item.readyState === 'READY' &&
      /^dpl_[a-zA-Z0-9]+$/.test(item.id),
    '部署未就绪或项目不符',
  )

  return item
}

async function aliases() {
  return Promise.all(domains.map((name) => deployment(name)))
}

export function agreedDeployment(items) {
  assert(
    items.length === domains.length &&
      items.every((item) => item.id === items[0].id),
    '正式域名指向不一致，暂停发布',
  )

  return items[0]
}

async function build() {
  const { url, key } = await verifyProductionConfig(
    config(),
    env.SUPABASE_PROJECT_REF,
  )

  output('publishable_key', key)

  const built = JSON.parse(
    readFileSync('build/experience-file-view-config.json', 'utf8'),
  )

  const root = '.vercel/output/'

  assert(
    built.VITE_SUPABASE_URL === url &&
      built.VITE_SUPABASE_PUBLISHABLE_KEY === key &&
      [
        'static/app.html',
        'static/index.html',
        'static/workspace.html',
        'functions/api/workspace-start.func',
        'functions/api/experience-file-view.func',
      ].every((p) => existsSync(root + p)),
    '构建目标或产物不符',
  )

  const assets = root + 'static/assets/'
  const release = readFileSync('scripts/fonts/published.txt', 'utf8').trim()

  const prefix =
    url + '/storage/v1/object/public/' + fontBucket + '/' + release + '/'

  const font = readdirSync(assets)
    .filter((name) => name.endsWith('.css'))
    .map(
      (name) =>
        readFileSync(assets + name, 'utf8')
          .split(prefix)[1]
          ?.match(/^[a-z0-9-]+\.woff2/)?.[0],
    )
    .find(Boolean)

  assert(font, '构建缺少已发布的字体版本')

  const response = await request(prefix + font)

  assert(
    response.headers.get('content-type')?.startsWith('font/woff2'),
    '字体响应异常',
  )

  await response.body?.cancel()

  writeFileSync(
    root + 'static/gresume-release.json',
    JSON.stringify({ sha, run: env.GITHUB_RUN_ID }),
  )
}

export function manifest(commit, deploymentId, version) {
  return {
    sha: commit,
    deployment_id: deploymentId,
    promoted_at: new Date().toISOString(),
    version,
  }
}

async function run(step) {
  if (step === 'build') return build()
  if (step === 'candidate') {
    const url = new URL(env.CANDIDATE_URL)
    const item = await deployment(url.hostname)

    checkCandidate(item, id, sha)
    assert(url.origin === 'https://' + item.url, '候选地址与实际部署不符')

    output('deployment_id', item.id)

    return
  }

  if (step === 'confirmed') {
    for (let i = 0; i < 12; i++) {
      if ((await aliases()).every((item) => item.id === target)) {
        await verifySite()

        const { version } = JSON.parse(readFileSync('package.json', 'utf8'))

        writeFileSync(
          'release-manifest.json',
          JSON.stringify(manifest(sha, target, version)),
        )

        return
      }

      await wait(5000)
    }

    throw new Error('未确认正式域名全部切换，请核对 Vercel 后重试')
  }

  validateProject(await get('v9/projects/' + id), org, id)

  if (step === 'project') return

  assert(/^dpl_[a-zA-Z0-9]+$/.test(target), '候选 ID 无效')

  const candidate = await deployment(target)

  checkCandidate(candidate, id, sha)
  assert(candidate.id === target, '候选 ID 不一致')

  const current = agreedDeployment(await aliases())

  checkMain()

  if (step === 'before-promote') {
    assert(current.id === env.BEFORE_ID, '验收期间正式部署已变化')

    return
  }

  assert(
    step === 'preflight' &&
      env.SUPABASE_AUTO_DEPLOY_DISABLED === 'true' &&
      /^sb_publishable_[\w-]+$/.test(env.SUPABASE_PUBLISHABLE_KEY ?? ''),
    '生产配置未核实',
  )

  // 正式站资源和 Vercel 指向同一提交后，才能拿它作为目录差异的基线。
  const live = await marker()

  assert(current.meta?.releaseSha === live.sha, '线上部署与发布标记不一致')
  git('merge-base', '--is-ancestor', live.sha, sha)
  output('base_sha', live.sha)
  output('before_id', current.id)
  output('already_live', current.id === target)
}

if (import.meta.main) await run(process.argv[2])
