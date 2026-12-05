// Run with Node in the built npm scaffold while mock-catalog.mjs is listening.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { NodePluginSandbox } from '@shiqianjiang/ceru-plugin-core/node'
import { requestNetwork } from '@shiqianjiang/ceru-plugin-core/network'
import { readArtifact } from '@shiqianjiang/ceru-plugin-issuer'

const { config } = JSON.parse(await readFile('ceru.plugin.json', 'utf8'))
const origin = new URL(config.apiOrigin).origin
assert.equal(new URL(origin).hostname, '127.0.0.1')
let granted = true
let privateGranted = true
let requests = 0
const runtime = new NodePluginSandbox(async (method, input) => {
  if (method === 'config.get') return config
  if (method === 'permissions.query') {
    assert.equal(input.key, 'catalog-http')
    return { status: granted ? 'granted' : 'denied' }
  }
  if (method === 'http.request') {
    assert.equal(input.permissionKey, 'catalog-http')
    assert.equal(new URL(input.url).origin, origin)
    requests++
    return requestNetwork(input, () => privateGranted)
  }
  throw new Error('Unexpected host call: ' + method)
}, () => {})

try {
  await runtime.start(readArtifact(await readFile('dist/plugin.js')))
  const search = (query, cursor) => runtime.invoke('provider', 'fixture', 'tracks.search', [
    { query, limit: 1, cursor, kinds: ['track'], filters: {} },
  ])
  const first = await search('Test Tone 17')
  assert.equal(first.nextCursor, '1')
  const second = await search('Test Tone 17', first.nextCursor)
  assert.equal(second.nextCursor, undefined)
  const tracks = [...first.items, ...second.items]
  assert.deepEqual(tracks.map(t => [t.ref.id, t.title, ...t.metadata.artists]), [
    ['fixture-a', 'Test Tone 17', 'Fixture A'], ['fixture-b', 'Test Tone 17', 'Fixture B'],
  ])
  assert.deepEqual((await search('Fixture B')).items.map(t => t.ref.id), ['fixture-b'])
  assert.deepEqual((await search('unknown')).items, [])
  await assert.rejects(search('Test Tone 17', 'bad-cursor'), /400/)
  privateGranted = false
  await assert.rejects(search('Test Tone 17'), /局域网/)
  const beforeDenial = requests
  granted = false
  await assert.rejects(search('Test Tone 17'), /denied/)
  assert.equal(requests, beforeDenial)
  console.log('HTTP worker passed: mapping, cursor, empty result, HTTP error and both denied grants.')
} finally {
  runtime.dispose()
}
