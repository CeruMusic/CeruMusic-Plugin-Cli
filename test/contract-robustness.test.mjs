import assert from 'node:assert/strict'
import test from 'node:test'
import vm from 'node:vm'
import { RPC, createRpcMethods } from '../packages/core/dist/contract.js'
import { createDispatcher } from '../packages/core/dist/dispatch.js'

const manifest = {
  manifestVersion: 3,
  id: 'demo.robustness',
  name: 'Robustness Test',
  version: '1.0.0',
  engines: { hostApi: '^3.0.0', logicRuntime: 'ceru-js@1' },
  entry: {},
  provides: {
    actions: [{ id: 'sync-job', title: 'Sync Job' }],
    providers: [{ id: 'ownsrc', name: 'Own Source' }],
  },
}

const makeCall = (permissionKey) => ({
  permissionKey,
  operation: { id: 'op-robust', deadlineAt: Date.now() + 5000 },
})

const validTrackEntity = {
  ref: { kind: 'track', scope: 'provider', providerId: 'wy', id: '186016' },
  title: '晴天',
  capabilities: ['music.resolve@1'],
  metadata: { artists: ['周杰伦'] },
}

test('CORE contract preserves backwards-compatible inputs (float seek, spread setMode, empty quality/suggestedName, cross-realm VM objects, nested storage JSON) while blocking invalid & unsafe calls', async () => {
  let queueResult = {
    items: [validTrackEntity],
    currentIndex: 0,
    revision: 'rev-1',
  }
  let toggleResult = true
  let aiResult = { text: 'ok' }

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
        [RPC.services.player.play]: async () => null,
        [RPC.services.player.seek]: async () => null,
        [RPC.services.player.setVolume]: async () => null,
        [RPC.services.player.setMode]: async () => null,
        [RPC.services.queue.get]: async () => queueResult,
        [RPC.services.queue.append]: async () => queueResult,
        [RPC.services.queue.replace]: async () => queueResult,
        [RPC.services.queue.remove]: async () => queueResult,
        [RPC.services.queue.reorder]: async () => queueResult,
        [RPC.services.queue.clear]: async () => ({ items: [], currentIndex: -1, revision: 'rev-2' }),
        [RPC.services.favorites.toggle]: async () => toggleResult,
        [RPC.services.history.list]: async () => ({ items: [validTrackEntity] }),
        [RPC.services.localMusic.list]: async () => ({ items: [validTrackEntity] }),
        [RPC.services.downloads.create]: async () => [],
        [RPC.services.downloads.pause]: async () => null,
        [RPC.services.files.saveText]: async () => null,
        [RPC.services.clipboard.writeText]: async () => null,
        [RPC.services.settings.get]: async () => ({}),
        [RPC.services.settings.update]: async () => null,
        [RPC.services.window.control]: async () => null,
        [RPC.services.hotkeys.register]: async () => ({ dispose() {} }),
        [RPC.services.tasks.schedule]: async () => ({ id: 'job-1' }),
        [RPC.services.tasks.cancel]: async () => null,
        [RPC.services.rooms.join]: async () => ({ joined: true }),
        [RPC.services.rooms.requestTrack]: async () => null,
        [RPC.services.ai.generate]: async () => aiResult,
        [RPC.storage.get]: async () => null,
        [RPC.storage.set]: async () => null,
        [RPC.storage.delete]: async () => null,
      },
      hooks,
    ),
  )

  // 1. Backwards-compatibility checks for existing plugins:
  // Float positionMs (e.g. duration * 0.5) must still succeed
  await client.player.seek(12345.67, makeCall('player.control'))
  // Spreading full PlayerState into setMode must NOT break on extra properties
  await client.player.setMode(
    {
      status: 'playing',
      positionMs: 1000,
      repeat: 'one',
      shuffle: false,
    },
    makeCall('player.control'),
  )
  // player.play accepts undefined (resume), ResourceRef, or ContentEntity
  await client.player.play(undefined, makeCall('player.control'))
  await client.player.play(validTrackEntity, makeCall('player.control'))
  // downloads.create accepts empty quality '' and ContentEntity
  await client.downloads.create(
    { tracks: [validTrackEntity], quality: '' },
    makeCall('downloads.create'),
  )
  // files.saveText accepts omitted or empty suggestedName
  await client.files.saveText({ text: 'hello' }, { id: 'op', deadlineAt: Date.now() + 5000 })
  await client.files.saveText(
    { suggestedName: '', text: 'hello' },
    { id: 'op', deadlineAt: Date.now() + 5000 },
  )
  // Cross-realm object literal from Node vm context must pass isPlainRecord
  const vmRequest = vm.runInNewContext('({ prompt: "Recommend jazz", extraHint: true })')
  assert.deepEqual(await client.ai.generate(vmRequest, makeCall('ai.use')), { text: 'ok' })
  // storage.set allows arbitrary nested JSON including field names like "constructor" / "prototype"
  await client.storage.set({
    key: 'cached-schema',
    value: { meta: { constructor: 'auto', prototype: 'v1' } },
  })

  // 2. New APIs: queue.clear & favorites.toggle
  const cleared = await client.queue.clear(makeCall('player.control'))
  assert.deepEqual(cleared, { items: [], currentIndex: -1, revision: 'rev-2' })
  assert.equal(await client.favorites.toggle(undefined, makeCall('library.write')), true)
  assert.equal(await client.favorites.toggle(validTrackEntity, makeCall('library.write')), true)

  // 3. Robustness rejections on malformed / dangerous inputs:
  await assert.rejects(client.player.seek(-1, makeCall('player.control')), /Invalid player\.seek/)
  await assert.rejects(
    client.player.seek(Number.NaN, makeCall('player.control')),
    /Invalid player\.seek/,
  )
  await assert.rejects(
    client.player.setVolume(1.5, makeCall('player.control')),
    /Invalid player\.setVolume/,
  )
  await assert.rejects(
    client.player.setMode({ repeat: 'forever' }, makeCall('player.control')),
    /Invalid player\.setMode/,
  )
  await assert.rejects(
    client.queue.reorder([], '', makeCall('player.control')),
    /Invalid queue\.reorder revision/,
  )
  await assert.rejects(
    client.clipboard.writeText('a'.repeat(1024 * 1024 + 10), makeCall('clipboard.write')),
    /1 MiB/,
  )
  await assert.rejects(
    client.settings.update(
      JSON.parse('{"__proto__":{"polluted":true}}'),
      makeCall('settings.write'),
    ),
    /Invalid settings\.update/,
  )
  await assert.rejects(
    client.storage.set({ key: '__proto__', value: 1 }),
    /Invalid storage key/,
  )
  await assert.rejects(
    client.storage.set({ key: { key: 'k', pluginId: 'other.plugin' }, value: 1 }),
    /Cannot mutate another plugin/,
  )
  await assert.rejects(
    client.storage.set({ key: 'k', pluginId: 'other.plugin', value: 1 }),
    /Invalid storage request payload/,
  )
  await assert.rejects(
    client.tasks.schedule(
      { id: 'job', intervalMs: 1000, commandId: 'sync-job' },
      makeCall('background.run'),
    ),
    /Invalid tasks\.schedule/,
  )
  await assert.rejects(
    client.hotkeys.register(
      { id: 'hk1', accelerator: 'CommandOrControl+L', commandId: 'undeclared-action' },
      makeCall('hotkeys.register'),
    ),
    /Invalid hotkeys\.register/,
  )
  await assert.rejects(
    client.window.control('destroy', makeCall('window.control')),
    /Invalid window\.control/,
  )

  // 4. Malformed Host return validation
  queueResult = { items: [], currentIndex: 0, revision: '' }
  await assert.rejects(client.queue.get(makeCall('player.read')), /Invalid queue state/)

  toggleResult = 'yes'
  await assert.rejects(
    client.favorites.toggle(undefined, makeCall('library.write')),
    /Invalid favorites\.toggle result/,
  )
})
