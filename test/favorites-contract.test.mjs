import assert from 'node:assert/strict'
import test from 'node:test'
import { HOST_SERVICE_EVENT_NAMES } from '../packages/sdk/dist/index.js'
import {
  RPC,
  createRpcMethods,
  validateFavoriteTarget,
} from '../packages/core/dist/contract.js'
import { createDispatcher } from '../packages/core/dist/dispatch.js'

const manifest = {
  manifestVersion: 3,
  id: 'demo.favorites',
  name: 'Favorites Test',
  version: '1.0.0',
  engines: { hostApi: '^3.0.0', logicRuntime: 'ceru-js@1' },
  entry: {},
  provides: {
    providers: [{ id: 'ownsrc', name: 'Own Source' }],
  },
}

const makeCall = (permissionKey = 'library.read') => ({
  permissionKey,
  operation: { id: 'op-fav', deadlineAt: Date.now() + 5000 },
})

test('HOST_SERVICE_EVENT_NAMES includes favorites.changed', () => {
  assert.ok(HOST_SERVICE_EVENT_NAMES.includes('favorites.changed'))
})

test('validateFavoriteTarget accepts public, local, ContentEntity, lightweight lookup and own private tracks, while rejecting cross-plugin private or unsafe targets', () => {
  const validTargets = [
    { kind: 'track', providerId: 'wy', id: '186016' },
    { kind: 'track', scope: 'provider', providerId: 'tx', id: '0039MnYb0qxYhV' },
    { kind: 'track', providerId: 'local', id: 'local-hash-1' },
    { kind: 'track', pluginId: 'local.library', providerId: 'local', id: 'local-hash-2' },
    { source: 'local', id: 'local-song-3' },
    { providerId: 'kg', id: 'kg-99' },
    {
      ref: { kind: 'track', scope: 'provider', providerId: 'wy', id: '186016' },
      title: '晴天',
      metadata: { artists: ['周杰伦'] },
    },
    {
      kind: 'track',
      pluginId: 'demo.favorites',
      providerId: 'ownsrc',
      connectionId: 'conn-1',
      id: 'priv-1',
    },
  ]

  for (const target of validTargets) {
    assert.doesNotThrow(() => validateFavoriteTarget(target, manifest))
  }

  // Foreign private connectionId track must be rejected
  assert.throws(
    () =>
      validateFavoriteTarget(
        {
          kind: 'track',
          pluginId: 'other.plugin',
          providerId: 'othersrc',
          connectionId: 'conn-other',
          id: 'priv-2',
        },
        manifest,
      ),
    /belong to the calling plugin/,
  )

  // Own pluginId with undeclared providerId on private connectionId must be rejected
  assert.throws(
    () =>
      validateFavoriteTarget(
        {
          kind: 'track',
          pluginId: 'demo.favorites',
          providerId: 'undeclared',
          connectionId: 'conn-1',
          id: 'priv-3',
        },
        manifest,
      ),
    /belong to the calling plugin/,
  )

  // Foreign private pluginId (without scope: 'provider') must be rejected
  assert.throws(
    () =>
      validateFavoriteTarget(
        {
          kind: 'track',
          pluginId: 'other.plugin',
          providerId: 'wy',
          id: '186016',
        },
        manifest,
      ),
    /belong to the calling plugin/,
  )

  // Non-track ResourceRef must be rejected
  assert.throws(
    () => validateFavoriteTarget({ kind: 'playlist', providerId: 'wy', id: 'pl-1' }, manifest),
    /only accept track targets/,
  )

  // Missing or invalid providerId / id
  assert.throws(() => validateFavoriteTarget({ id: '186016' }, manifest), /providerId\/source/)
  assert.throws(() => validateFavoriteTarget({ providerId: 'wy', id: '' }, manifest), /non-empty/)
  assert.throws(() => validateFavoriteTarget(null, manifest), /Invalid favorite track target/)
  assert.throws(() => validateFavoriteTarget([], manifest), /Invalid favorite track target/)

  // Prototype-pollution key must be rejected
  const polluted = JSON.parse('{"__proto__":{"polluted":true},"providerId":"wy","id":"1"}')
  assert.throws(() => validateFavoriteTarget(polluted, manifest), /Unsafe favorite track property/)
})

test('favorites RPC contract enforces permissions, input bounds and host result schemas', async () => {
  let containsResult = [true, false]
  let isLikedResult = true
  let currentResult = {
    track: {
      ref: { kind: 'track', scope: 'provider', providerId: 'wy', id: '186016' },
      title: '晴天',
      capabilities: ['music.resolve@1'],
      metadata: { artists: ['周杰伦'] },
    },
    liked: true,
    playlistId: 'fav-list-1',
  }
  let listResult = {
    items: [
      {
        ref: { kind: 'track', scope: 'provider', providerId: 'local', id: 'local-1' },
        title: '本地歌曲',
        capabilities: ['music.resolve@1'],
        metadata: { artists: ['未知歌手'] },
      },
    ],
  }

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
        [RPC.services.favorites.contains]: async () => containsResult,
        [RPC.services.favorites.isLiked]: async () => isLikedResult,
        [RPC.services.favorites.getCurrent]: async () => currentResult,
        [RPC.services.favorites.list]: async () => listResult,
        [RPC.services.favorites.add]: async () => undefined,
        [RPC.services.favorites.remove]: async () => undefined,
        [RPC.services.player.getState]: async () => ({
          status: 'playing',
          track: currentResult.track,
          liked: true,
          positionMs: 1200,
          durationMs: 240000,
          volume: 0.8,
          muted: false,
          repeat: 'off',
          shuffle: false,
        }),
      },
      hooks,
    ),
  )

  // 1. Permission checks
  await assert.rejects(
    client.favorites.isLiked({ source: 'wy', id: '186016' }, makeCall('player.read')),
    /Denied:library\.read/,
  )
  await assert.rejects(
    client.favorites.getCurrent(makeCall('player.read')),
    /Denied:library\.read/,
  )
  await assert.rejects(
    client.favorites.add([{ kind: 'track', providerId: 'wy', id: '186016' }], makeCall('library.read')),
    /Denied:library\.write/,
  )
  await assert.rejects(
    client.favorites.remove([{ source: 'local', id: '1' }], makeCall('library.read')),
    /Denied:library\.write/,
  )

  // 2. Valid queries & mutations
  assert.equal(await client.favorites.isLiked({ source: 'wy', id: '186016' }, makeCall()), true)
  assert.deepEqual(
    await client.favorites.contains(
      [
        { source: 'wy', id: '186016' },
        { source: 'local', id: 'local-2' },
      ],
      makeCall(),
    ),
    [true, false],
  )
  assert.deepEqual(await client.favorites.getCurrent(makeCall()), currentResult)

  // Idle / missing playlist state in getCurrent
  currentResult = { track: null, liked: false, playlistId: null }
  assert.deepEqual(await client.favorites.getCurrent(makeCall()), {
    track: null,
    liked: false,
    playlistId: null,
  })

  // Empty batch lookup
  containsResult = []
  assert.deepEqual(await client.favorites.contains([], makeCall()), [])

  // List & player.getState.liked
  const page = await client.favorites.list(undefined, makeCall())
  assert.equal(page.items.length, 1)
  const playerState = await client.player.getState(makeCall('player.read'))
  assert.equal(playerState.liked, true)

  await client.favorites.add(
    [{ kind: 'track', providerId: 'wy', id: '186016' }],
    makeCall('library.write'),
  )
  await client.favorites.remove([{ source: 'local', id: 'local-1' }], makeCall('library.write'))

  // 3. Input bound rejections
  const tooMany = Array.from({ length: 501 }, (_, i) => ({ source: 'wy', id: String(i + 1) }))
  await assert.rejects(client.favorites.contains(tooMany, makeCall()), /0\.\.500/)

  const tooManyWrite = Array.from({ length: 201 }, (_, i) => ({ source: 'wy', id: String(i + 1) }))
  await assert.rejects(client.favorites.add(tooManyWrite, makeCall('library.write')), /0\.\.200/)

  await assert.rejects(client.favorites.list('x'.repeat(129), makeCall()), /cursor/)

  // 4. Malformed Host return value rejections (CORE robustness)
  containsResult = [true] // length mismatch for 2 inputs
  await assert.rejects(
    client.favorites.contains(
      [
        { source: 'wy', id: '1' },
        { source: 'wy', id: '2' },
      ],
      makeCall(),
    ),
    /Invalid favorites\.contains result/,
  )

  isLikedResult = 'yes'
  await assert.rejects(
    client.favorites.isLiked({ source: 'wy', id: '1' }, makeCall()),
    /Invalid favorites\.isLiked result/,
  )

  currentResult = { track: null, liked: 'yes', playlistId: null }
  await assert.rejects(
    client.favorites.getCurrent(makeCall()),
    /requires boolean liked/,
  )

  listResult = { items: 'not-an-array' }
  await assert.rejects(client.favorites.list(undefined, makeCall()), /Invalid/)
})
