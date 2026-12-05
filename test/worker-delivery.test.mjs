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
