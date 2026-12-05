import { definePlugin } from '@shiqianjiang/ceru-plugin-sdk'

// A semicolon fits the desktop's single-line input. Newlines work in direct calls.
function readRows(value) {
  const songs = new Map()
  const records = value.split(/[;\n]/)
  for (const [index, record] of records.entries()) {
    if (!record.trim()) continue
    const fields = record.split('|').map(field => field.trim())
    if (fields.length !== 3 || fields.some(field => !field)) {
      throw new Error(`Record ${index + 1}: expected ID|title|artist`)
    }
    const [id, title, artist] = fields
    if (!songs.has(id)) songs.set(id, { id, title, artist })
  }
  return [...songs.values()]
}

export default definePlugin(ctx => {
  const importerId = 'text-list'
  ctx.playlistImporters.register(importerId, {
    async getTracks({ value, cursor, limit }, operation) {
      operation.signal.throwIfAborted()
      const songs = readRows(value)
      const start = Number(cursor ?? 0)
      if (!Number.isSafeInteger(start) || start < 0 || !Number.isSafeInteger(limit) || limit < 1) {
        throw new Error('Invalid import page')
      }
      const page = songs.slice(start, start + limit)
      const end = start + page.length
      return {
        name: 'Fixture playlist',
        items: page.map(song => ({
          ref: { pluginId: ctx.plugin.id, providerId: importerId, kind: 'track', id: song.id },
          title: song.title,
          metadata: { artists: [song.artist] },
          capabilities: [],
          playable: false,
        })),
        totalEstimate: songs.length,
        ...(end < songs.length ? { nextCursor: String(end) } : {}),
      }
    },
  })
  ctx.actions.register('open-import', () => ctx.ui.playlistImport.open({ importerId }))
})
