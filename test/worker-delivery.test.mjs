import assert from 'node:assert/strict'
import test from 'node:test'
import { getEventListeners } from 'node:events'
import { NodePluginSandbox } from '../packages/core/dist/node.js'
import { readArtifact } from '../packages/issuer/dist/index.js'

const manifest = {
  manifestVersion: 3, id: 'test.delivery', name: 'Delivery', version: '1.0.0',
  engines: { hostApi: '^3.0.0', logicRuntime: 'ceru-js@1' },
  entry: { logic: { module: 'logic.main' } },
  provides: { actions: [{ id: 'state', title: 'State' }] },
}
const artifact = readArtifact('exports.manifest=' + JSON.stringify(manifest) + `;
  exports.activate = function (ctx) {
    let revision
    ctx.events.on('queue.changed', value => { revision = value.revision })
    ctx.actions.register('state', input => ({ revision, input }))
  }
`)

test('distinct large queue events preserve order on a single long-lived worker', async t => {
  const worker = new NodePluginSandbox(async () => null, () => {})
  t.after(() => worker.dispose())
  await worker.start(artifact)
  const items = Array.from({ length: 802 }, (_, id) => ({ id, title: '模拟曲目'.repeat(64) }))
  for (let revision = 1; revision <= 160; revision++) {
    await worker.send('host-event', { event: 'queue.changed', value: { items, revision } })
    const input = '曲目 "' + revision + '"\n🎵'
    assert.deepEqual(await worker.invoke('action', 'state', '', [input]), { revision, input })
  }
})

test('failed sends release their operation and old workers cannot close a new generation', async t => {
  const worker = new NodePluginSandbox(async () => null, () => {})
  t.after(() => worker.dispose())
  await worker.start(artifact)
  const { signal } = new AbortController()
  await assert.rejects(worker.invoke('action', 'state', '', [() => {}], signal, 'reused'), /clone/i)
  assert.equal(getEventListeners(signal, 'abort').length, 0)
  const first = worker.invoke('action', 'state', '', [1], signal, 'reused')
  await assert.rejects(worker.invoke('action', 'state', '', [2], signal, 'reused'), /already in use/)
  assert.equal((await first).input, 1)
  assert.equal(getEventListeners(signal, 'abort').length, 0)
  await assert.rejects(worker.start(artifact), /already active/)
  worker.dispose()
  await worker.start(artifact)
  assert.equal((await worker.invoke('action', 'state', '', [3])).input, 3)
})

test('intentional dispose emits no spurious closed event, pre-aborted signals skip RPC, and hooks.invalidate works cleanly', async t => {
  const closedEvents = []
  const invalidated = []
  const errorLogs = []
  const hookManifest = {
    manifestVersion: 3,
    id: 'test.hook-lifecycle',
    name: 'Hook Lifecycle',
    version: '1.0.0',
    engines: { hostApi: '^3.0.0', logicRuntime: 'ceru-js@1' },
    entry: { logic: { module: 'logic.main' } },
    provides: {
      actions: [
        { id: 'invalidate', title: 'Invalidate' },
        { id: 'abortedRpc', title: 'Aborted RPC' },
      ],
    },
    uses: {
      permissions: [
        { key: 'lyrics', name: 'lyrics.intercept', reason: 'Transform lyrics' },
        { key: 'read', name: 'player.read', reason: 'Read player' },
      ],
    },
  }
  const hookArtifact = readArtifact(
    'exports.manifest=' +
      JSON.stringify(hookManifest) +
      `;
    exports.activate = function (ctx) {
      const off = ctx.hooks.on('lyrics.transform', async (_op, next) => await next())
      ctx.effects.add(off)
      ctx.actions.register('invalidate', async (name) => {
        await ctx.hooks.invalidate(name ?? undefined)
        return 'ok'
      })
      ctx.actions.register('abortedRpc', async (_input, operation) => {
        await new Promise((resolve) => operation.signal.addEventListener('abort', resolve, { once: true }))
        return ctx.player.getState({ permissionKey: 'read', operation })
      })
    }
  `,
  )
  let playerStateCalls = 0
  const worker = new NodePluginSandbox(
    async (method, data) => {
      if (method === 'hooks.invalidate') {
        invalidated.push(data)
        return null
      }
      if (method === 'services.player.getState') {
        playerStateCalls++
        return null
      }
      return null
    },
    (type, data) => {
      if (type === 'closed') closedEvents.push(data)
      if (type === 'log' && data?.level === 'error') errorLogs.push(data)
    },
  )
  t.after(() => worker.dispose())
  await worker.start(hookArtifact)

  // Valid registered hook invalidation succeeds; unregistered hook name rejects
  assert.equal(await worker.invoke('action', 'invalidate', '', ['lyrics.transform']), 'ok')
  assert.deepEqual(invalidated, [{ name: 'lyrics.transform' }])
  await assert.rejects(worker.invoke('action', 'invalidate', '', ['lyrics.load']), /not registered/)

  // Pre-aborted operation signal must reject immediately inside sandbox without dispatching RPC to host
  const abortController = new AbortController()
  const abortedCall = worker.invoke('action', 'abortedRpc', '', [null], abortController.signal)
  setTimeout(() => abortController.abort(), 15)
  await assert.rejects(abortedCall, /cancelled/i)
  assert.equal(playerStateCalls, 0)

  // Intentional dispose must NOT emit 'closed' after worker.terminate() completes
  worker.dispose()
  await new Promise((resolve) => setTimeout(resolve, 60))
  assert.deepEqual(closedEvents, [])
  assert.deepEqual(errorLogs, [])
})
