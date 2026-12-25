import { progress } from './watch.mjs'
import { fontBucket } from '../fonts/storage.mjs'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { setTimeout as wait } from 'node:timers/promises'
import {
  checkCandidate,
  domains,
  requireState,
  validateProject,
} from './gates.mjs'
import { command } from './supabase.mjs'
import { request } from './verify.mjs'

export function github(env) {
  const call = async (path, data) => {
    const headers = {
      authorization: 'Bearer ' + env.GH_TOKEN,
      accept: 'application/vnd.github+json',
      'content-type': 'application/json',
    }

    const res = await request(
      'https://api.github.com/repos/506-FETL/resume/' + path,
      { headers, method: data ? 'POST' : 'GET', body: JSON.stringify(data) },
      data ? [201] : [200],
    )

    return res.json()
  }

  // 单独的 task 避免把 Vercel 或 Environment 自动产生的部署当成验收记录。
  const task = 'gresume-release'
  const environment = 'gresume-ledger'

  async function setStatus(id, state, phase) {
    const path = 'deployments/' + id + '/statuses'

    const status = await call(path, {
      state,
      description: phase,
      log_url:
        'https://github.com/506-FETL/resume/actions/runs/' + env.GITHUB_RUN_ID,
      auto_inactive: false,
    }).catch(async (error) => {
      // GitHub 可能已保存状态，不能因回执丢失再发一次写请求。
      const [saved] = await call(path + '?per_page=1')

      if (saved?.state !== state) throw error

      return saved
    })

    requireState(status.state === state, '发布检查点状态回执不符')
  }

  return {
    head: async () => (await call('branches/main')).commit.sha,
    checkBackendSource(from, to) {
      requireState(
        /^[0-9a-f]{40}$/.test(from) && to === env.GITHUB_SHA,
        '未决提交不符',
      )

      command('git', ['merge-base', '--is-ancestor', from, to])

      requireState(
        !command('git', ['diff', '--name-only', from, to, '--', 'supabase/']),
        '未决发布后后端源码有变化，请核对并手动恢复',
      )
    },
    async latest() {
      const records = await call(
        'deployments?task=' +
          task +
          '&environment=' +
          environment +
          '&per_page=1',
      )

      requireState(Array.isArray(records), '无法读取上次发布')

      if (!records.length) return null

      const record = records[0]
      const data = record.payload

      requireState(
        record.creator?.login === 'github-actions[bot]' &&
          record.environment === environment &&
          record.task === task &&
          record.sha === data?.sha &&
          data?.format === 1 &&
          data.project === env.VERCEL_PROJECT_ID,
        '上次发布记录来源异常',
      )

      if (data.phase === 'complete') {
        const [status] = await call(
          'deployments/' + record.id + '/statuses?per_page=1',
        )

        requireState(
          status?.state === 'success',
          '正式验收记录缺少成功回执，请核对后再发布',
        )
      }

      return { ...data, ledgerId: record.id }
    },
    async markFailure() {
      const last = await this.latest()

      if (
        !last ||
        last.phase === 'complete' ||
        last.sha !== env.GITHUB_SHA ||
        last.run !== env.GITHUB_RUN_ID ||
        last.attempt !== env.GITHUB_RUN_ATTEMPT
      )
        return

      await setStatus(last.ledgerId, 'failure', last.phase)
    },
    async record(data) {
      const record = await call('deployments', {
        ref: env.GITHUB_SHA,
        auto_merge: false,
        required_contexts: [],
        task,
        environment,
        production_environment: false,
        payload: {
          ...data,
          format: 1,
          project: env.VERCEL_PROJECT_ID,
          sha: env.GITHUB_SHA,
          run: env.GITHUB_RUN_ID,
          attempt: env.GITHUB_RUN_ATTEMPT,
        },
      })

      requireState(
        record.sha === env.GITHUB_SHA && record.id,
        '发布记录写入失败',
      )

      // 进度由 Production 作业展示。检查点只保存恢复数据，即使 runner 突然退出也不悬挂。
      await setStatus(
        record.id,
        data.phase === 'complete' ? 'success' : 'inactive',
        data.phase,
      )

      return record.id
    },
  }
}

export async function verifyProductionConfig(
  config,
  projectRef,
  get = request,
) {
  const url = 'https://' + projectRef + '.supabase.co'
  const key = config.VITE_SUPABASE_PUBLISHABLE_KEY

  requireState(
    /^[a-z]{20}$/.test(projectRef) &&
      config.VITE_SUPABASE_URL === url &&
      /^sb_publishable_[A-Za-z0-9_-]+$/.test(key),
    'Vercel Production 的 Supabase 地址或公开密钥不符',
  )

  // 先固定项目，再用公开接口核实密钥，绝不向配置中任意地址发请求。
  await get(url + '/auth/v1/settings', { headers: { apikey: key } })

  return { url, key }
}

export function uploadCandidate(cli, sha) {
  const args = [
    'deploy',
    '--prebuilt',
    // 文档预览的 WASM 单文件超过 Hobby 上传上限，交给 CLI 压缩分片。
    '--archive=tgz',
    '--prod',
    '--skip-domain',
    '--yes',
    '--meta',
    'releaseSha=' + sha,
  ]

  progress('预演候选上传并核对压缩清单')

  const report = JSON.parse(cli([...args, '--dry', '--json']))

  requireState(
    Array.isArray(report?.files) &&
      report.fileCount > 0 &&
      report.files.length === report.fileCount &&
      report.files.every(
        ({ size }) => Number.isSafeInteger(size) && size > 0,
      ) &&
      report.files.reduce((sum, file) => sum + file.size, 0) ===
        report.totalSize,
    'Vercel 上传预演未返回有效清单',
  )

  requireState(
    report.totalSize <= 100_000_000,
    '压缩产物超过 Hobby 100 MB 上传上限',
  )

  process.stdout.write(`候选上传预演通过，压缩包字节数 ${report.totalSize}\n`)

  progress('上传并等待候选部署就绪', 'long')

  const url = new URL(cli(args))

  requireState(
    url.protocol === 'https:' && url.hostname.endsWith('.vercel.app'),
    '候选地址无效',
  )

  return url.hostname
}

export function vercel(env) {
  let production

  const { VERCEL_ORG_ID: org, VERCEL_PROJECT_ID: id, VERCEL_TOKEN: token } = env

  const get = async (path) => {
    const response = await request(
      'https://api.vercel.com/' + path + '?teamId=' + encodeURIComponent(org),
      { headers: { authorization: 'Bearer ' + token } },
    )

    return response.json()
  }

  const cli = (args, buildEnv = {}) =>
    command('vercel', args, {
      ...buildEnv,
      VERCEL_ORG_ID: org,
      VERCEL_PROJECT_ID: id,
      VERCEL_TOKEN: token,
    })

  async function deployment(key) {
    const item = await get('v13/deployments/' + encodeURIComponent(key))

    requireState(
      item.projectId === id &&
        item.target === 'production' &&
        item.readyState === 'READY',
      '部署未就绪或项目不符',
    )

    return item
  }

  return {
    async project() {
      validateProject(
        await get('v9/projects/' + encodeURIComponent(id)),
        org,
        id,
      )

      if (!production) {
        progress('拉取正式构建配置')
        cli(['pull', '--yes', '--environment=production'])

        const config = parseEnv(
          readFileSync('.vercel/.env.production.local', 'utf8'),
        )

        production = await verifyProductionConfig(
          config,
          env.SUPABASE_PROJECT_REF,
        )
      }
    },
    get publishableKey() {
      return production.key
    },
    aliases: () =>
      Promise.all(domains.map(async (name) => (await deployment(name)).id)),
    async prepare(marker) {
      const base = production.url + '/storage/v1/object/public/' + fontBucket

      progress('构建正式候选产物', 'long')
      cli(['build', '--prod', '--yes'], { RESUME_FONT_BASE_URL: base })

      const built = JSON.parse(
        readFileSync('build/experience-file-view-config.json', 'utf8'),
      )

      const output = '.vercel/output/'

      requireState(
        built.VITE_SUPABASE_URL === production.url &&
          built.VITE_SUPABASE_PUBLISHABLE_KEY === production.key &&
          [
            'static/app.html',
            'static/index.html',
            'functions/api/workspace-start.func',
            'functions/api/experience-file-view.func',
          ].every((p) => existsSync(output + p)),
        '构建目标或两条 API 产物不符',
      )

      const release = readFileSync('scripts/fonts/published.txt', 'utf8').trim()
      const assets = output + 'static/assets/'

      requireState(
        readdirSync(assets).some(
          (name) =>
            name.endsWith('.css') &&
            readFileSync(assets + name, 'utf8').includes(
              base + '/' + release + '/',
            ),
        ),
        '正式构建缺少已校验的字体地址',
      )

      writeFileSync(
        output + 'static/gresume-release.json',
        JSON.stringify(marker),
      )

      const hostname = uploadCandidate(cli, marker.sha)

      progress('核对候选来源和部署状态')

      const item = await deployment(hostname)

      checkCandidate(item, id, marker.sha)

      return { id: item.id, sha: marker.sha, marker }
    },
    async candidate(target) {
      requireState(/^dpl_[a-zA-Z0-9]+$/.test(target.id), '部署 ID 不合法')

      const item = await deployment(target.id)

      requireState(item.id === target.id, '候选版本已被替换')

      if (target.marker) checkCandidate(item, id, target.sha)
      else
        requireState(
          item.id === env.RELEASE_BASE_DEPLOYMENT &&
            item.meta?.githubCommitSha === env.RELEASE_BASE_SHA,
          '无法核实初始正式版本',
        )

      return 'https://' + item.url
    },
    async promote(target) {
      cli(['promote', target.id, '--yes'])
    },
    async waitForAliases(target) {
      for (let i = 0; i < 12; i++) {
        if ((await this.aliases()).every((value) => value === target.id)) return

        await wait(5000)
      }

      throw new Error('域名尚未全部切换，请核对回执')
    },
  }
}
