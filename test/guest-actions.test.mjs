import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { GuestStore } from '../packages/core/dist/guest-store.js'
import { NodePluginSandbox } from '../packages/core/dist/node.js'
import { readArtifact } from '../packages/issuer/dist/index.js'

const base = { manifestVersion: 3, id: 'sample.guest', name: 'Sample', version: '1.0.0',
  engines: { hostApi: '^3.0.0', logicRuntime: 'ceru-js@1' }, entry: { logic: { module: 'main' } },
  provides: { actions: [{ id: 'ready', title: 'Ready' }] } }

test('concurrent surface actions retain their own legacy HTTP operation after awaiting', async () => {
  const plugin = readArtifact('exports.manifest=' + JSON.stringify(base) + `;
    exports.activate = ctx => {
      const bridge = ctx.modules.require('@ceru/legacy-http').createLegacyHttpBridge(ctx)
      ctx.actions.register('ready', async input => {
        await new Promise(done => setTimeout(done, input.delay))
        return (await bridge.httpFetch('https://example.invalid/' + input.name).promise).body
      })
    }`)
  const worker = new NodePluginSandbox(async (method, data) => {
    if (method === 'permissions.query') return { status: 'granted' }
    if (method === 'http.request') return { status: 200, headers: {}, body: data.operation.id }
    throw Error(method)
  }, () => {})
  try {
    await worker.start(plugin)
    const run = (name, delay) => worker.invoke('action', 'ready', '', [{ name, delay }], undefined, name)
    assert.deepEqual(await Promise.all([run('one', 15), run('two', 2)]), ['one', 'two'])
    const controller = new AbortController()
    const cancelled = worker.invoke('action', 'ready', '', [{ name: 'cancel', delay: 30 }], controller.signal)
    controller.abort()
    await assert.rejects(cancelled, /cancelled/)
  } finally { worker.dispose() }
})

test('Guest forwarding requires a declared action and per-guest permission', async t => {
  const root = await mkdtemp(join(tmpdir(), 'ceru-forward-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const manifest = { ...base, guestPolicy: { maxDepth: 1, allowedCapabilities: ['plugin.invoke'],
    networkScopeMode: 'per-guest-user-approved', allowNativeCode: false, allowRemoteCodeExecution: false },
    provides: { ...base.provides, guestAdapters: [{ id: 'sample', format: 'sample',
      compatibilityProfile: 'fixture', bootstrap: 'adapter', runtime: 'ceru-js@1',
      pluginActions: ['ready'], projectableProtocols: [] }] } }
  const artifact = readArtifact('exports.manifest=' + JSON.stringify(manifest) + `;exports.activate = () => {};
    exports.modules = { adapter: ctx => {
      ctx.handle(async (method, data) => method === 'environment' ? ctx.host : ctx.invokeHost('plugin.invoke', {action:method,input:data}))
      ctx.expose('initialize', () => ctx.ready({providers:[]}))
    } }`)
  let count = 0
  const store = new GuestStore({ root, artifact, approve: async () => true, authorize: async () => true,
    request: async () => { throw Error('unexpected') }, changed() {}, event() {},
    invokePlugin: async (_action, input) => { count++; return input } })
  t.after(() => store.dispose())
  const item = await store.install('sample', '/* @name fixture */\ninitialize()')
  await store.select(item.id)
  assert.equal((await store.invoke(item.id, 'environment', {})).hostKind, 'node-vm')
  await assert.rejects(store.invoke(item.id, 'other', {}), /未开放/)
  assert.deepEqual(await store.invoke(item.id, 'ready', 3), { guestId: item.id, input: 3 })
  await store.setPermissions(item.id, [])
  await assert.rejects(store.invoke(item.id, 'ready', 5), /未获准/)
  assert.equal(count, 1)
})
