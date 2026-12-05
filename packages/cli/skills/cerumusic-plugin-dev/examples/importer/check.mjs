// Run with Node in the built npm scaffold. This file is not part of the plugin.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { NodePluginSandbox } from '@shiqianjiang/ceru-plugin-core/node'
import { readArtifact } from '@shiqianjiang/ceru-plugin-issuer'

const runtime = new NodePluginSandbox(async method => {
  throw new Error('Unexpected host call: ' + method)
}, () => {})

try {
  await runtime.start(readArtifact(await readFile('dist/plugin.js')))
  const rows = ['101|晨光|林舟', '102|晨光|许遥', '101|晨光|重复记录']
  const page = (value, limit, cursor) =>
    runtime.invoke('playlist-importer', 'text-list', 'getTracks', [{ value, limit, cursor }])

  for (const delimiter of [';', '\r\n']) {
    const input = rows.join(delimiter)
    const first = await page(input, 1)
    assert.equal(first.totalEstimate, 2)
    assert.equal(first.nextCursor, '1')
    const second = await page(input, 1, first.nextCursor)
    assert.equal(second.nextCursor, undefined)
    const tracks = [...first.items, ...second.items]
    assert.deepEqual(tracks.map(t => [t.ref.id, t.title, ...t.metadata.artists]), [
      ['101', '晨光', '林舟'], ['102', '晨光', '许遥'],
    ])
    assert.ok(tracks.every(t => t.playable === false))
  }
  assert.deepEqual((await page('', 10)).items, [])
  await assert.rejects(page('101|晨光', 10), /Record 1/)
  console.log('Importer worker passed: identity, order, pagination, empty and malformed input.')
} finally {
  runtime.dispose()
}
