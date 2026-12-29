# Desktop services and persistence · 调用宿主与保存数据

Pick the owner first. `ctx.capabilities.get('files')` describes a host service and optionally its connected methods. `ctx.permissions.query({ key })` describes the plugin's grant. A connected method may still reject an unauthorized call, and a grant cannot connect a missing method.

**Logic fragment, JS/TS.** For a button that inspects a text file the user selects, declare action `count-text` and a `manifest.uses.permissions` entry with key `file-read`, name `files.read` and a reason describing this read. Register the handler inside `definePlugin`. It returns a string suitable for display. The number counts Unicode code points, including whitespace.

```js
ctx.actions.register('count-text', async (_input, operation) => {
  const files = await ctx.capabilities.get('files')
  const methods = files.methods
  if (!files.available || (methods && (!methods.includes('pick') || !methods.includes('readText')))) {
    return 'File reading is unavailable'
  }
  const [file] = await ctx.files.pick({ extensions: ['txt'], multiple: false }, operation)
  if (!file) return 'Cancelled'
  const key = 'file-read'
  let { status } = await ctx.permissions.query({ key })
  if (status === 'prompt') {
    const grant = await ctx.permissions.request({ key, intent: operation.userIntent })
    status = grant.status
  }
  if (status !== 'granted') return 'Read permission required'
  const text = await ctx.files.readText(file, { permissionKey: key, operation })
  return String(Array.from(text).length)
})
```

Use the returned file handle for the read. Test with a UTF-8 file containing exactly `A音` without a newline (expected `2`), cancel the picker, then revoke read access. Surface unexpected errors to the user. A directory picker returns a directory handle or `null`. For a requested download, a task ID means the task was accepted. Check task completion and the saved file before reporting success.

| User intent | Select and verify |
| --- | --- |
| Seek, clear or reorder the queue | `ctx.player.seek(positionMs, call)` uses milliseconds. `ctx.player.play(track, call)` resumes when `track` is `undefined`, or plays a `ResourceRef` / `ContentEntity`. `ctx.queue.get(readCall)` returns `items` and `revision`. Pass the refs and the read revision to `ctx.queue.reorder(refs, revision, controlCall)`, or clear via `ctx.queue.clear(controlCall)`. On a stale revision, reread and reassess the intended order. |
| Invoke a desktop operation | `ctx.app.operations.list()` returns the available operation names, schemas and permission names. Invoke a supported name via `ctx.app.call(name, input, { permissionKey, operation })`. For example, `playlist.create` returns `null`. If the next step needs the created playlist, read the library and resolve the actual target. |
| Save a plugin preference | Read `await ctx.storage.get('display-mode')`. A missing local key returns `null`. Validate the value against the supported options before use. Write a JSON value with `ctx.storage.set(key, value)`. Test a fresh install and an upgrade that already has the key. |
| Share a stored value | On a host supporting structured keys the owner can set `{ key, readableBy: [readerPluginId] }`. The reader uses `get({ pluginId: ownerId, key })`. An empty allowlist revokes sharing. External reads may reject. Use this for shared JSON data, and use a declared service for callable behavior. |
| Read config or account state | `ctx.config.get()` reads effective configuration. Store mutable preferences in storage. `ctx.account` accesses the desktop user's session. `ctx.accounts` manages the plugin's own upstream connections. |
| Check or update favorites ("我的喜欢") | Current song: `(await ctx.player.getState(playerReadCall)).liked` (`player.read`), `await ctx.favorites.getCurrent(libraryReadCall)` (`{ track, liked, playlistId }`, `library.read`), or toggle atomically via `await ctx.favorites.toggle(undefined, libraryWriteCall)` (`library.write`, returns new `liked: boolean`). Lookup any local playlist song, local music file (`source: 'local'`) or online track (`source: 'wy'` / `'tx'` / `'kg'` / `'kw'` / `'mg'`): `await ctx.favorites.isLiked(target, libraryReadCall)` or batch `await ctx.favorites.contains(targets, libraryReadCall)` (up to 500 items; `target` accepts `ContentEntity`, `ResourceRef` or `{ source, id }` / `{ providerId, id }`). Browse liked tracks with `ctx.favorites.list(cursor, libraryReadCall)`. Add/remove/toggle with `ctx.favorites.add`, `ctx.favorites.remove`, and `ctx.favorites.toggle(target, libraryWriteCall)` (`library.write`). Subscribe to live changes via `ctx.events.on('favorites.changed', e => ...)` (`library.read`) or `ctx.events.on('player.changed', s => ...)` (`player.read`). |
| Call Host AI APIs, modular widgets or whole AI UI | Without permission prompt: `await ctx.ai.getStatus()` inspects readiness (`configured`, `enabled`, `state`: `'ready' \| 'disabled' \| 'missing_api_key' \| 'missing_base_url' \| 'missing_model'`, `reason`) and Host AI type (`provider`, `protocol`, `deployment`, `billingMode`, `model`) with zero secrets exposed, `ctx.events.on('ai.changed', s => ...)` observes changes, `ctx.ai.openSettings(operation?)` opens Host AI setup, and `ctx.ai.promptInput` / `ctx.ai.askQuestions` / `ctx.ai.pickOption` open standalone Host input/question/option UI widgets. In Vue views, `useHostComponents()` also provides `AiStatusBanner`, `AiPromptInput`, `AiQuestionCard`, `AiOptionPills`, and `AiMessageCard`. With `ai.use` (Host shows an explicit token/fee caution dialog): `ctx.ai.generate`, `ctx.ai.chat`, `ctx.ai.generateJson`, `ctx.ai.askDialog`, and `ctx.ai.openCopilot`. See [AI Agent & Host AI services](ai-agent.md). |
| Use other host services | For history, local music, clipboard, settings, downloads, devices, rooms, window controls, tasks and hotkeys, inspect the specific method on `HostServices`, its availability and its permission declaration. Register user-triggered callbacks with the matching action ID. For hotkeys, retain and dispose the registration. |

[SDK signatures](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.3/packages/sdk/src/services.ts) · [Permission per method](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.3/packages/core/src/contract.ts) · [Storage key and ACL types](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.3/packages/sdk/src/storage.ts) · [Desktop service wiring](https://github.com/timeshiftsauce/CeruMusic/blob/v2.6.1/src/main/services/plugin/hostServices.ts)

## Favorites ("我的喜欢") and current track liked status

Before calling newly added methods on older hosts, inspect `(await ctx.capabilities.get('favorites')).methods`.

- **Current playing track liked state**:
  - If the plugin already holds `player.read`, `const state = await ctx.player.getState(playerCall)` includes `state.liked: boolean` (`false` when idle or unliked), and `ctx.events.on('player.changed', state => ...)` re-fires immediately whenever the current track is liked or unliked. Hook handlers with `player.read` also receive `op.state.player?.liked`.
  - With `library.read`, `await ctx.favorites.getCurrent(libraryReadCall)` returns `{ track, liked, playlistId }` (`playlistId` is `null` if the user has not created `"我的喜欢"` yet — read queries never throw on a missing favorites playlist).
- **Check whether local or online songs are already liked (`library.read`)**:
  - Single lookup: `await ctx.favorites.isLiked(target, libraryReadCall)` -> `boolean`.
  - Batch lookup (up to 500 items): `await ctx.favorites.contains(targets, libraryReadCall)` -> `boolean[]` aligned with `targets`.
  - `target` (`FavoriteTrackTarget`) accepts any of:
    1. A `ContentEntity` returned by `ctx.library.playlists.getTracks`, `ctx.localMusic.list`, `ctx.music.search`, `ctx.queue.get`, or `ctx.player.getState`;
    2. A `ResourceRef` (`{ kind: 'track', providerId: 'wy', id: '186016' }` or `{ kind: 'track', providerId: 'local', id: '...' }`, with or without `scope: 'provider'`);
    3. A lightweight lookup `{ source: 'local', id }` / `{ providerId: 'wy', id }`.
  - Cross-plugin isolation: public and local tracks can be queried freely, whereas private `connectionId` tracks belonging to another plugin are rejected by `CORE`.
- **Browse, mutate, toggle, and observe**:
  - `await ctx.favorites.list(cursor, libraryReadCall)` returns `Page<ContentEntity>` (`library.read`).
  - `await ctx.favorites.add(tracks, libraryWriteCall)` and `await ctx.favorites.remove(tracks, libraryWriteCall)` (`library.write`).
  - `await ctx.favorites.toggle(target, libraryWriteCall)` (`library.write`) atomically flips the liked state of `target` (or the currently playing song when `target` is `undefined`) through the `track.like` hook pipeline and returns the post-operation `liked: boolean`.
  - `ctx.events.on('favorites.changed', ({ track, liked, playlistId }) => ...)` and `ctx.events.on('track.like:done', event => ...)` observe committed like/unlike updates (`library.read`). For account plugins syncing hearts with an upstream platform, prefer `provides.accounts[].capabilities: ['likes']` (`likes.set`) or these post-commit events rather than pre-commit `ctx.hooks.on('track.like')` (`library.intercept`). When writing synced platform tracks into `"我的喜欢"` via `ctx.favorites.add`, keep public platform songs on `scope: 'provider'` without `connectionId` so the Host UI unifies liked status across search, playlists, and active account views.

## DLNA discovery and disconnect

Check `(await ctx.capabilities.get('devices')).methods` before using the desktop DLNA controls.
With a `devices.control` permission key, `await ctx.devices.refreshDlna(call)` waits for an active scan
and returns the DLNA outputs. `ctx.devices.list(call)` lists local and DLNA outputs without starting a scan.
Use the returned opaque ID with `ctx.devices.select(id, call)`. New hosts mark the active output
with `selected: true`. To return to local playback call `ctx.devices.disconnectDlna(id, call)` with
that DLNA ID. A stale ID returns false and leaves the currently selected device alone.
