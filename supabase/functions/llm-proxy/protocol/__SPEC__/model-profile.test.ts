import { strict as assert } from 'node:assert'
import { modelProfile } from '../../../shared/model-profile.ts'
import { validateRequest, buildUpstreamBody } from '../request.ts'
import { buildImportModelRequest } from '../../../resume-import/core.ts'
import { computeCost } from '../../settlement/pricing.ts'
import {
  ANALYSIS_COST,
  ATS_SYSTEM_MARKER,
} from '../../../shared/model-contract.ts'

Deno.test('只有系统标明 ATS 评估时才按检测页展示的额度计费', () => {
  const content = `你是 ${ATS_SYSTEM_MARKER}。`

  assert.deepEqual(computeCost([{ role: 'system', content }]), {
    action: 'ats',
    cost: ANALYSIS_COST,
  })

  assert.equal(computeCost([{ role: 'user', content }]).cost, 1)
})

Deno.test('模型只从服务端任务配置选择，API 前缀和上传服务同源', () => {
  const env: Record<string, string> = {
    MODEL_BASE_URL: 'https://model.invalid/v1/',
    MODEL_CHAT: 'main',
    MODEL_FAST: 'lite',
    MODEL_PROTOCOL: 'openai',
  }

  const profile = modelProfile((name) => env[name])

  assert.equal(profile.completions, 'https://model.invalid/v1/chat/completions')
  assert.equal(profile.files, 'https://model.invalid/v1/files')

  const input = {
    messages: [{ role: 'user', content: '测试' }],
    thinking: { type: 'disabled' },
  }

  assert.equal(validateRequest({ ...input, model: 'main' }).ok, false)
  assert.equal(validateRequest({ ...input, model: 'files' }).ok, false)

  const request = validateRequest({ ...input, model: 'assistant' })

  if (!request.ok) throw Error(request.code)

  const payload = buildUpstreamBody(request, request.messages, profile)

  assert.equal(payload.model, 'main')
  assert.ok(!('thinking' in payload))
  assert.equal(buildImportModelRequest([], profile).model, 'lite')
  assert.ok(!('thinking' in buildImportModelRequest([], profile)))
  assert.equal(buildUpstreamBody(request).model, 'deepseek-v4-pro')
  assert.equal(buildImportModelRequest([]).model, 'deepseek-flash')

  assert.throws(() =>
    modelProfile((name) =>
      name === 'MODEL_BASE_URL' ? 'http://host.invalid' : undefined,
    ),
  )
})
