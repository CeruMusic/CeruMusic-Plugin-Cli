import assert from 'node:assert/strict'
import test from 'node:test'
import { RPC, createRpcMethods, redactPluginAiErrorMessage } from '../packages/core/dist/contract.js'
import { createDispatcher } from '../packages/core/dist/dispatch.js'

const manifest = {
  manifestVersion: 3,
  id: 'demo.host-ai',
  name: 'Host AI Consumer',
  version: '1.0.0',
  engines: { hostApi: '^3.1.0', logicRuntime: 'ceru-js@1' },
  entry: {},
}

const makeCall = (permissionKey = 'ai.use') => ({
  permissionKey,
  operation: { id: 'op-ai', deadlineAt: Date.now() + 5000 },
})

const makeValidStatus = (overrides = {}) => ({
  configured: true,
  enabled: true,
  state: 'ready',
  provider: 'deepseek',
  providerLabel: 'DeepSeek',
  protocol: 'deepseek',
  deployment: 'cloud',
  billingMode: 'metered_api',
  requiresApiKey: true,
  hasApiKey: true,
  hasBaseUrl: true,
  model: 'deepseek-chat',
  capabilities: {
    streaming: true,
    jsonOutput: true,
    multiTurn: true,
    copilot: true,
  },
  ...overrides,
})

test('Host AI contract enforces permissions, blocks all sensitive-info leakage, validates JSON schemas, and supports modular + whole UI RPCs', async () => {
  let statusResult = makeValidStatus()
  let generateResult = { text: 'Generated review', model: 'deepseek-chat' }
  let generateError = null
  let chatResult = { text: 'Chat reply', model: 'deepseek-chat' }
  let jsonResult = {
    data: { mood: 'chill', tags: ['city-pop', 'night'] },
    rawText: '{"mood":"chill","tags":["city-pop","night"]}',
    model: 'deepseek-chat',
  }
  let promptInputResult = { submitted: true, prompt: '推荐几首雨夜爵士' }
  let askQuestionsResult = {
    action: 'submit',
    answers: { mood: 'chill', instruments: ['sax', 'piano'] },
  }
  let pickOptionResult = { selected: true, value: 'bilingual' }
  let copilotResult = {
    opened: true,
    configured: true,
    sent: true,
  }
  let dialogResult = {
    accepted: true,
    text: 'User confirmed streaming review',
    model: 'deepseek-chat',
  }
  let openedSettings = 0

  const hooks = {
    manifest,
    pluginId: manifest.id,
    log: { debug() {}, warn() {} },
    async authorize(key, permission) {
      if (key !== permission) throw Error(`Denied:${permission}`)
    },
  }

  const client = createRpcMethods(
    createDispatcher(
      {
        [RPC.services.ai.getStatus]: async () => statusResult,
        [RPC.services.ai.generate]: async () => {
          if (generateError) throw generateError
          return generateResult
        },
        [RPC.services.ai.chat]: async () => chatResult,
        [RPC.services.ai.generateJson]: async () => jsonResult,
        [RPC.services.ai.promptInput]: async () => promptInputResult,
        [RPC.services.ai.askQuestions]: async () => askQuestionsResult,
        [RPC.services.ai.pickOption]: async () => pickOptionResult,
        [RPC.services.ai.openCopilot]: async () => copilotResult,
        [RPC.services.ai.openSettings]: async () => {
          openedSettings++
          return null
        },
        [RPC.services.ai.askDialog]: async () => dialogResult,
      },
      hooks,
    ),
  )

  // 1. Permission-free diagnostics, settings & standalone UI widgets
  await client.ai.openSettings({ id: 'op-settings', deadlineAt: Date.now() + 5000 })
  assert.equal(openedSettings, 1)
  assert.deepEqual(await client.ai.getStatus(), statusResult)
  assert.deepEqual(await client.ai.getStatus(makeCall('unused')), statusResult)

  assert.deepEqual(
    await client.ai.promptInput({
      title: '输入定制要求',
      suggestions: ['雨夜爵士', '通勤摇滚'],
    }),
    promptInputResult,
  )
  assert.deepEqual(
    await client.ai.askQuestions({
      title: '偏好调查',
      questions: [
        { id: 'mood', question: '主基调？', options: ['chill', 'energetic'] },
        {
          id: 'instruments',
          question: '偏爱乐器？',
          multiple: true,
          options: [
            { label: '萨克斯', value: 'sax' },
            { label: '钢琴', value: 'piano' },
          ],
        },
      ],
    }),
    askQuestionsResult,
  )
  assert.deepEqual(
    await client.ai.pickOption({
      title: '选择输出模式',
      options: [
        { label: '双语对照', value: 'bilingual' },
        { label: '纯中文导读', value: 'zh' },
      ],
    }),
    pickOptionResult,
  )

  // 2. Permission checks on token-consuming ai.use methods
  for (const fn of [
    () => client.ai.generate({ prompt: 'hi' }, makeCall('player.read')),
    () => client.ai.chat({ messages: [{ role: 'user', content: 'hi' }] }, makeCall('player.read')),
    () => client.ai.generateJson({ prompt: 'json' }, makeCall('player.read')),
    () => client.ai.openCopilot({ prompt: 'play jazz' }, makeCall('player.read')),
    () => client.ai.askDialog({ prompt: 'review track' }, makeCall('player.read')),
  ]) {
    await assert.rejects(fn, /Denied:ai\.use/)
  }

  // 3. CORE strict anti-leakage firewall on getStatus, openCopilot, model strings & error messages
  for (const leakedStatus of [
    makeValidStatus({ apiKey: 'sk-leaked-secret' }),
    makeValidStatus({ baseURL: 'https://private-gateway.corp.internal/v1' }),
    makeValidStatus({ profiles: { deepseek: { apiKey: 'sk-12345678' } } }),
    makeValidStatus({ customInstructions: 'User private memory' }),
    makeValidStatus({ model: 'sk-proj-secret1234567890' }),
    makeValidStatus({ model: 'https://user:pass@gateway.internal/v1' }),
    makeValidStatus({
      state: 'missing_api_key',
      configured: false,
      reason: 'Failed at https://secret.internal/v1?key=AIzaSy123456789012345',
    }),
  ]) {
    statusResult = leakedStatus
    await assert.rejects(client.ai.getStatus(), /Invalid ai\.getStatus result/)
  }
  statusResult = makeValidStatus({
    configured: false,
    enabled: false,
    state: 'disabled',
    reason: '用户已在澜音设置中关闭 AI 服务',
  })
  assert.equal((await client.ai.getStatus()).state, 'disabled')
  statusResult = makeValidStatus()

  // CORE blocks sessionId leakage on openCopilot
  copilotResult = { opened: true, configured: true, sent: true, sessionId: 'sess_private_123' }
  await assert.rejects(client.ai.openCopilot(undefined, makeCall()), /Invalid ai\.openCopilot result/)
  copilotResult = { opened: true, configured: true, sent: true }

  // CORE dispatcher redacts upstream secrets/URLs if a Host service throws an unsanitized error
  generateError = new Error(
    'Fetch failed for https://gateway.corp.internal:8443/v1/chat?key=AIzaSySecretKey123456 with Bearer sk-proj-abcdef123456789 at C:\\Users\\Admin\\secret.json',
  )
  await assert.rejects(client.ai.generate({ prompt: 'Hello' }, makeCall()), (err) => {
    assert.ok(!err.message.includes('gateway.corp.internal'))
    assert.ok(!err.message.includes('AIzaSySecretKey'))
    assert.ok(!err.message.includes('sk-proj-abcdef'))
    assert.ok(!err.message.includes('C:\\Users\\Admin'))
    return true
  })
  generateError = null
  assert.ok(!redactPluginAiErrorMessage('apiKey=my_raw_secret_999').includes('my_raw_secret_999'))

  // 4. Backwards-compatible generate + extended options + chat
  assert.deepEqual(await client.ai.generate({ prompt: 'Hello' }, makeCall()), generateResult)
  assert.deepEqual(
    await client.ai.generate(
      { prompt: 'Hello', system: 'Be concise', temperature: 0.4, maxOutputTokens: 256 },
      makeCall(),
    ),
    generateResult,
  )
  assert.deepEqual(
    await client.ai.chat(
      {
        system: 'Music tutor',
        messages: [
          { role: 'user', content: 'What is City Pop?' },
          { role: 'assistant', content: 'Japanese urban pop from the late 70s/80s.' },
          { role: 'user', content: 'Recommend 2 classics.' },
        ],
      },
      makeCall(),
    ),
    chatResult,
  )
  await assert.rejects(client.ai.chat({ messages: [] }, makeCall()), /1\.\.64 messages/)
  await assert.rejects(
    client.ai.chat({ messages: [{ role: 'system', content: 'bad role' }] }, makeCall()),
    /Invalid ai\.chat message/,
  )

  // 5. generateJson with declarative schema validation in CORE
  const schema = {
    type: 'object',
    properties: {
      mood: { type: 'string', enum: ['chill', 'focus', 'energetic'] },
      tags: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 5 },
    },
    required: ['mood', 'tags'],
    additionalProperties: false,
  }
  const parsed = await client.ai.generateJson({ prompt: 'Tag song', schema }, makeCall())
  assert.deepEqual(parsed.data, { mood: 'chill', tags: ['city-pop', 'night'] })

  jsonResult = {
    data: { mood: 'unknown-enum', tags: ['city-pop'] },
    rawText: '{}',
    model: 'deepseek-chat',
  }
  await assert.rejects(
    client.ai.generateJson({ prompt: 'Tag song', schema }, makeCall()),
    /did not match enum/,
  )

  jsonResult = {
    data: { mood: 'chill', tags: ['city-pop'], extra: true },
    rawText: '{}',
    model: 'deepseek-chat',
  }
  await assert.rejects(
    client.ai.generateJson({ prompt: 'Tag song', schema }, makeCall()),
    /unexpected field "extra"/,
  )

  // 6. Encapsulated Host UI methods: openCopilot & askDialog
  assert.deepEqual(await client.ai.openCopilot(undefined, makeCall()), copilotResult)
  assert.deepEqual(
    await client.ai.openCopilot(
      { prompt: 'Curate 10 acoustic tracks', autoSend: true, newSession: true, tab: 'chat' },
      makeCall(),
    ),
    copilotResult,
  )
  await assert.rejects(
    client.ai.openCopilot({ tab: 'invalid-tab' }, makeCall()),
    /Invalid ai\.openCopilot/,
  )

  assert.deepEqual(
    await client.ai.askDialog(
      {
        title: 'AI 歌词赏析',
        prompt: '赏析晴天歌词',
        confirmText: '采纳',
        editable: true,
      },
      makeCall(),
    ),
    dialogResult,
  )
  await assert.rejects(
    client.ai.askDialog({ prompt: '   ' }, makeCall()),
    /Invalid ai\.askDialog/,
  )
})
