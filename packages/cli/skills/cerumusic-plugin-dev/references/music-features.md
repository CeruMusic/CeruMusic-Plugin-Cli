# Playlists, charts, lyrics and sharing · 音乐扩展契约

## Choose the caller · 谁在调用谁

| User entry | Implement or call | Acceptance input |
| --- | --- | --- |
| Browse a provider's playlists | Implement `playlists.search(request, operation)`, `categories(operation)`, `list(ref, cursor, operation)` or `get(ref, cursor, operation)` as required. `get` returns a playlist track page. A plugin consuming installed sources uses `ctx.music.playlists.*` with a service call. | Two playlist IDs with the same title, one playlist with two pages of tracks, and an empty playlist. |
| Browse charts | Provider `charts.list(operation)` returns chart entities. `charts.getTracks(ref, cursor, operation)` returns their tracks. A home section can choose `kind: "charts"` and the actual `providerIds`. | Select chart A then B and confirm each list uses the selected ref. |
| Search suggestions or artwork | `tracks.suggest(query, operation)` and `tracks.hotSearch(operation)` return strings. `tracks.artwork(ref, operation)` returns a URL or `undefined`. Optional `artworkHires(ref, request, operation)` can use `request.artworkUrl` and `targetSize` as hints. | A known title, no suggestions, and a track with no higher-resolution cover. |
| Choose a playback quality | Declare `provides.providers[].qualities` lowest to highest. Preserve the same IDs in track metadata and the resolver. SDK `selectQuality(order, available, requested)` applies that order. | With `['low','medium','high']` and only `['low','high']` available, requesting `'medium'` selects `'low'`. Test unavailable media and verify actual playback. |

Follow the SDK's grouped method names and the target host's method dispatch for each contribution. A provider ID, a method such as `playlists.get` and a protocol ID in the manifest each identify a different part of the integration. Copy supported protocol strings from the target version's working implementation. For paste-to-import, follow [the importer contract](import.md).

## Fetch lyrics or convert an existing document · 取词与转换

`tracks.lyrics(ref, operation)` fetches lyrics for a track. A converter instead receives text or a document from the host. Declare `provides.lyricConverters[]` with an ID, title and supported input formats. Register that ID with `ctx.lyricConverters.register(id, { parse, export })`. Keep the supplied track reference. Timed lines use milliseconds. Untimed text uses `lines: []` and `plainText`.

**JS/TS fragment for the body of `parse(request, operation)` in a plain-text converter.** Input `'Fixture line'` should round-trip as untimed text. Implement the `export` callback separately for formats the plugin supports. It receives `{ document, format }` and returns `{ format, text, mime, extension }`. Handle an unsupported format explicitly.

```js
operation.signal.throwIfAborted()
if (request.format !== 'plain') throw new Error('Expected plain lyrics')
return { format: 'crlyric', version: 1, track: request.track, offsetMs: 0,
  lines: [], plainText: request.text }
```

For timed input test a line starting at 1.25 seconds (expected `startTimeMs: 1250`), empty input, seeking, and translation/word timing when advertised. Use original fixture text.

## Share links · 分享描述与服务端解析

User-facing desktop sharing uses `ctx.sharing.create` with a `ShareDescriptor` and a service call. A provider's `sharing.describe` builds data. A separate server-side resolver uses `manifest.entry.share.module` and its own `ShareResolverContext`; only explicitly selected config keys belong there. Its `request` returns `{ body, statusCode, headers }`, and its exported resolver supplies `musicUrl(source, musicInfo, quality)`. Keep private connection IDs, credentials and time-limited media URLs out of public sharing metadata. Test opening a public fixture from the recipient's environment.

[Provider and share signatures](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/sdk/src/index.ts) · [Consumer Music API](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/sdk/src/music-api.ts) · [Quality selection](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/sdk/src/quality.ts) · [Lyric converter](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/sdk/src/lyrics.ts) · [Share resolver](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/sdk/src/share.ts) · [Desktop resolver export](https://github.com/timeshiftsauce/CeruMusic/blob/v2.6.1/src/main/services/plugin/shared/shareResolver.ts)
