import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { readFunctions } from '../../scripts/deployment/supabase.mjs'
import { hash } from '../../scripts/deployment/gates.mjs'
import { supervise } from '../../scripts/deployment/watch.mjs'

function fixture() {
  const fn = {
    slug: 'demo',
    status: 'ACTIVE',
    version: 1,
    verify_jwt: true,
    ezbr_sha256: hash('bundle'),
    entrypoint_path: 'file:///supabase/functions/demo/index.ts',
  }

  const calls = []

  const remote = ([, action], folder) => {
    calls.push(action)

    if (action === 'list') return { functions: [{ ...fn }] }

    assert.equal(action, 'download')

    const path = join(folder, 'supabase/functions/demo')

    mkdirSync(path, { recursive: true })

    writeFileSync(
      join(path, 'index.ts'),
      'export const version = ' + fn.version,
    )
  }

  return { fn, calls, remote }
}

test('同一轮发布复核不重复下载，仍前后读取清单，版本或包变化重新下载', () => {
  const { fn, calls, remote } = fixture()
  const cache = new Map()
  const run = () => readFunctions(remote, undefined, cache)
  const first = run()

  assert.deepEqual(run(), first)
  assert.deepEqual(calls, ['list', 'download', 'list', 'list', 'list'])
  fn.version++
  assert.notEqual(run().demo.tree, first.demo.tree)
  fn.ezbr_sha256 = hash('new')
  assert.equal(run().demo.bundle, fn.ezbr_sha256)
  fn.verify_jwt = false
  assert.equal(run().demo.jwt, false)
  assert.equal(calls.filter((v) => v === 'download').length, 4)
})

test('读回期间鉴权改变不能接受，也不能缓存未核实的结果', () => {
  const { fn, remote, calls } = fixture()
  const cache = new Map()

  const drift = (args, folder) => {
    const result = remote(args, folder)

    if (args[1] === 'download') fn.verify_jwt = false

    return result
  }

  assert.throws(() => readFunctions(drift, undefined, cache), /替换/)
  assert.equal(cache.size, 0)
  fn.verify_jwt = true
  readFunctions(remote, undefined, cache)
  assert.equal(calls.filter((s) => s === 'download').length, 2)
})

test('相同清单返回顺序变化不影响复验，入口变化或状态失效不能复用', () => {
  const { fn, remote } = fixture()
  const cache = new Map()

  const second = {
    ...fn,
    slug: 'other',
    entrypoint_path: 'file:///supabase/functions/other/index.ts',
  }

  let reads = 0
  let downloads = 0

  const load = () =>
    readFunctions(
      (args, dir) => {
        if (args[1] === 'list') {
          reads++

          return { functions: reads % 2 === 0 ? [fn, second] : [second, fn] }
        }

        downloads++

        if (args[2] === 'demo') return remote(args, dir)

        const path = join(dir, 'supabase/functions/other')

        mkdirSync(path, { recursive: true })
        writeFileSync(join(path, 'index.ts'), 'export const other = true')
      },
      undefined,
      cache,
    )

  assert.deepEqual(load(), load())
  assert.equal(downloads, 2)
  second.entrypoint_path = 'file:///supabase/functions/unexpected/index.ts'
  assert.throws(load, /入口/)
  fn.status = 'FAILED'
  second.status = 'FAILED'
  assert.throws(load, /状态/)
})

test(
  '发布子进程同步阻塞时也能报出最后阶段并按时退出，不重发命令',
  { timeout: 6000 },
  async () => {
    const logs = []

    const result = await supervise(
      [
        '-e',
        `
          process.send({stage:'候选站验收'})
          process.on('SIGTERM',()=>{})
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,3000)
 `,
      ],
      { idleMs: 500, heartbeatMs: 100, log: (s) => logs.push(s) },
    )

    assert.notEqual(result, 0)
    assert.equal(logs.filter((s) => s.includes('开始 候选站验收')).length, 1)

    assert.ok(
      logs.some((s) => s.includes('仍在执行') && s.includes('候选站验收')),
    )

    assert.ok(logs.some((s) => s.includes('超时') && s.includes('候选站验收')))
  },
)

test('正常完成与异常退出均保留真实退出码并记录耗时', async () => {
  for (const code of [0, 5]) {
    const logs = []

    const result = await supervise(
      [
        '-e',
        `process.send({stage:'核对后端'});process.send({stage:'正式站验收'});process.exitCode=${code}`,
      ],
      { log: (s) => logs.push(s) },
    )

    assert.equal(result, code)
    assert.ok(logs.some((s) => s.includes('核对后端') && s.includes('耗时')))

    assert.ok(
      logs.some(
        (s) => s.includes(code ? '失败' : '完成') && s.includes('正式站验收'),
      ),
    )
  }
})

for (const block of ['route.fetch', 'page.close', 'browser.close']) {
  test(
    '浏览器验收在 ' + block + ' 停滞时报告准确位置且不继续发布',
    { timeout: 10000 },
    async () => {
      const logs = []

      const result = await supervise(
        [
          '--input-type=module',
          '-e',
          `
      import { chromium } from '@playwright/test'
      import { verifySite } from './scripts/deployment/verify.mjs'
      globalThis.fetch=async url=>url.endsWith('workspace-start')
        ?new Response('{}',{status:400,headers:{'cache-control':'no-store'}})
        :Response.json({error:'请先登录后查看资料。'},{status:401})
      const pause = name=>name===${JSON.stringify(block)}
        ?new Promise(resolve=>setTimeout(resolve,1600))
        :Promise.resolve()
      const target = {first(){return this}, waitFor(){},count(){return 1}}
      chromium.launch=async()=>({
        newPage:async()=>({
          route(pattern,handle){
            if(${JSON.stringify(block)}==='route.fetch')void handle({
              request:()=>({url:()=>'https://test.invalid/a',method:()=>'GET',headers:()=>({})}),
              fetch:()=>pause('route.fetch'),abort:async()=>{}
            })
          }, goto(){return {ok:()=>true}},
          url(){return 'https://test.invalid/'},
          locator(){return target},getByText(){return target},
          unrouteAll(){},close(){return pause('page.close')}
        }),
        close(){return pause('browser.close')}
      })
      await verifySite('https://test.invalid',{VERCEL_AUTOMATION_BYPASS_SECRET:'private-sample'})
      process.send({stage:'不应切换域名'})
    `,
        ],
        { cleanupMs: 120, log: (s) => logs.push(s) },
      )

      const label = {
        'route.fetch': '结束网络请求',
        'page.close': '关闭页面',
        'browser.close': '关闭浏览器',
      }[block]

      assert.notEqual(result, 0)

      assert.ok(
        logs.some(
          (s) =>
            s.includes('超时') && s.includes(label) && s.includes('受保护部署'),
        ),
      )

      assert.ok(
        !logs.some(
          (s) => s.includes('不应切换域名') || s.includes('private-sample'),
        ),
      )
    },
  )
}

test('受保护站验收期间直到关页仍拦截写入，下载完成才关闭，不能放过失败的资源', async (t) => {
  const { chromium } = await import('@playwright/test')
  const { verifySite } = await import('../../scripts/deployment/verify.mjs')
  const origin = 'https://preview.invalid'
  const secret = 'fixture-value'
  let status = 200
  let checked = 0

  t.mock.method(globalThis, 'fetch', async (url) =>
    url.endsWith('workspace-start')
      ? new Response('{}', {
          status: 400,
          headers: { 'cache-control': 'no-store' },
        })
      : Response.json({ error: '请先登录后查看资料。' }, { status: 401 }),
  )

  t.mock.method(chromium, 'launch', async () => ({
    close: async () => {},
    newPage: async () => {
      let handle
      let request
      let served = false

      const locator = {
        first: () => locator,
        waitFor: async () => {},
        count: () => 1,
      }

      return {
        route: async (_, handler) => {
          handle = handler
        },
        url: () => origin,
        locator: () => locator,
        getByText: () => locator,
        goto: async (url) => {
          if (url === origin + '/workspace')
            request = handle({
              request: () => ({
                url: () => origin + '/page.js',
                method: () => 'GET',
                headers: () => ({}),
              }),
              fetch: async (options) => {
                assert.equal(options.maxRedirects, 0)

                assert.equal(
                  options.headers['x-vercel-protection-bypass'],
                  secret,
                )

                await new Promise((resolve) => setTimeout(resolve, 10))

                return { status: () => status }
              },
              fulfill: async () => {
                served = true
              },
              abort: async () => {},
            })

          return { ok: () => true }
        },
        unrouteAll: async () => {
          throw Error('移除拦截会让后续请求直达服务器')
        },
        close: async () => {
          assert.ok(served)
          await request

          let blocked = false

          await handle({
            request: () => ({ method: () => 'POST' }),
            abort: async () => {
              blocked = true
            },
          })

          assert.ok(blocked)
          checked++
        },
      }
    },
  }))

  const verify = () =>
    verifySite(origin, { VERCEL_AUTOMATION_BYPASS_SECRET: secret })

  await verify()
  assert.equal(checked, 2)
  status = 403
  await assert.rejects(verify(), /资源读取失败/)
})
