import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

// 仅传固定的阶段名和已校验的函数名，不传命令参数、响应或凭据。
export function progress(stage, kind = 'normal') {
  process.send?.({ stage, kind })
}

// 子进程可能阻塞在同步 CLI 或浏览器关闭上，计时器必须与发布进程分开。
export function supervise(
  args,
  {
    idleMs = 180_000,
    cleanupMs = 30_000,
    heartbeatMs = 30_000,
    log = (line) => process.stdout.write(line + '\n'),
  } = {},
) {
  return new Promise((resolve, reject) => {
    // 构建、迁移和上传有独立的十分钟 CLI 上限，留出退出时间。
    const limits = {
      normal: idleMs,
      long: 660_000,
      browser: 60_000,
      cleanup: cleanupMs,
    }

    const worker = spawn(process.execPath, args, {
      detached: true,
      stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    })

    let stage = '初始化发布'
    let started = performance.now()
    let stopped = false
    let timer

    const elapsed = () =>
      Math.round((performance.now() - started) / 1000) + ' 秒'

    function stop() {
      if (
        stopped ||
        !worker.pid ||
        worker.exitCode !== null ||
        worker.signalCode
      )
        return

      stopped = true

      // 只结束本次运行的独立进程组。远端可能已提交，保留发布账本交给恢复流程。
      try {
        process.kill(-worker.pid, 'SIGKILL')
      } catch (error) {
        if (error.code !== 'ESRCH') throw error
      }
    }

    function deadline(ms) {
      clearTimeout(timer)

      timer = setTimeout(() => {
        log(
          '::error::发布超时 ' +
            stage +
            '，耗时 ' +
            elapsed() +
            '，请先核对远端状态，勿重复提交',
        )

        stop()
      }, ms)
    }

    deadline(idleMs)

    const beat = setInterval(
      () => log('仍在执行 ' + stage + '，已用 ' + elapsed()),
      heartbeatMs,
    )

    process.once('SIGINT', stop)
    process.once('SIGTERM', stop)

    worker.on('message', ({ stage: next, kind }) => {
      if (stopped) return

      // 失败后也会进入退出会话、关闭浏览器等清理阶段。切换阶段不代表验收通过。
      log(stage + '，耗时 ' + elapsed())
      started = performance.now()
      stage = next
      log('开始 ' + stage)
      deadline(limits[kind] ?? idleMs)
    })

    worker.once('error', reject)

    worker.once('close', (code) => {
      clearTimeout(timer)
      clearInterval(beat)
      process.off('SIGINT', stop)
      process.off('SIGTERM', stop)

      const result = stopped ? 1 : (code ?? 1)

      log(
        (result ? '发布失败，最后阶段 ' : '发布完成，最后阶段 ') +
          stage +
          '，耗时 ' +
          elapsed(),
      )

      resolve(result)
    })
  })
}

if (import.meta.main) {
  process.exitCode = await supervise([
    fileURLToPath(new URL('./release.mjs', import.meta.url)),
  ])
}
