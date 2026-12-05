// Developer-side Node fixture. It listens only on loopback and serves invented metadata.
import { createServer } from 'node:http'

const catalog = [
  { key: 'fixture-a', label: 'Test Tone 17', creator: 'Fixture A' },
  { key: 'fixture-b', label: 'Test Tone 17', creator: 'Fixture B' },
]
const server = createServer((request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1')
  response.setHeader('content-type', 'application/json')
  if (request.method !== 'GET' || url.pathname !== '/tracks') {
    response.writeHead(404).end(JSON.stringify({ error: 'unknown fixture route' }))
    return
  }
  const query = (url.searchParams.get('q') ?? '').trim().toLowerCase()
  const offset = Number(url.searchParams.get('after') ?? 0)
  const limit = Number(url.searchParams.get('take') ?? 1)
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1) {
    response.writeHead(400).end(JSON.stringify({ error: 'invalid page parameters' }))
    return
  }
  const hits = query ? catalog.filter(song =>
    [song.label, song.creator].some(field => field.toLowerCase().includes(query))
  ) : []
  const rows = hits.slice(offset, offset + Math.min(limit, 100))
  const end = offset + rows.length
  response.end(JSON.stringify({ rows, ...(end < hits.length ? { after: String(end) } : {}) }))
})
server.listen(Number(process.argv[2] ?? 47831), '127.0.0.1', () => {
  console.log(`http://127.0.0.1:${server.address().port}/`)
})
