import { definePlugin } from '@shiqianjiang/ceru-plugin-sdk'

// The local tutorial server owns rows, key, label and creator.
// The CeruMusic plugin owns the conversion to Page and ResourceRef.
export default definePlugin(async ctx => {
  const { apiOrigin } = await ctx.config.get()
  const client = ctx.http.create({ baseURL: apiOrigin, permissionKey: 'catalog-http', requestPermission: true })
  ctx.providers.register('fixture', {
    tracks: {
      async search(request, operation) {
        const body = await client.get('tracks', {
          operation,
          query: { q: request.query, take: request.limit, after: request.cursor },
        })
        if (!body || !Array.isArray(body.rows)) throw new Error('Expected catalog rows')
        if (body.after !== undefined && (typeof body.after !== 'string' || !body.after || body.after === request.cursor)) {
          throw new Error('Invalid continuation from catalog')
        }
        const items = body.rows.map(row => {
          if (!row || ![row.key, row.label, row.creator].every(v => typeof v === 'string' && v.trim())) {
            throw new Error('Invalid catalog row')
          }
          return {
            ref: { pluginId: ctx.plugin.id, providerId: 'fixture', kind: 'track', id: row.key },
            title: row.label,
            metadata: { artists: [row.creator] },
            capabilities: [],
            playable: false,
          }
        })
        return { items, ...(body.after === undefined ? {} : { nextCursor: body.after }) }
      },
    },
  })
})
