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
| Seek or reorder the queue | `ctx.player.seek(positionMs, call)` uses milliseconds. `ctx.queue.get(readCall)` returns `items` and `revision`. Pass the refs and the read revision to `ctx.queue.reorder(refs, revision, controlCall)`. On a stale revision, reread and reassess the intended order. |
| Invoke a desktop operation | `ctx.app.operations.list()` returns the available operation names, schemas and permission names. Invoke a supported name via `ctx.app.call(name, input, { permissionKey, operation })`. For example, `playlist.create` returns `null`. If the next step needs the created playlist, read the library and resolve the actual target. |
| Save a plugin preference | Read `await ctx.storage.get('display-mode')`. A missing local key returns `null`. Validate the value against the supported options before use. Write a JSON value with `ctx.storage.set(key, value)`. Test a fresh install and an upgrade that already has the key. |
| Share a stored value | On a host supporting structured keys the owner can set `{ key, readableBy: [readerPluginId] }`. The reader uses `get({ pluginId: ownerId, key })`. An empty allowlist revokes sharing. External reads may reject. Use this for shared JSON data, and use a declared service for callable behavior. |
| Read config or account state | `ctx.config.get()` reads effective configuration. Store mutable preferences in storage. `ctx.account` accesses the desktop user's session. `ctx.accounts` manages the plugin's own upstream connections. |
| Use other host services | For favorites, history, local music, clipboard, settings, downloads, devices, rooms, AI, window controls, tasks and hotkeys, inspect the specific method on `HostServices`, its availability and its permission declaration. Register user-triggered callbacks with the matching action ID. For hotkeys, retain and dispose the registration. |

[SDK signatures](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.3/packages/sdk/src/services.ts) · [Permission per method](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.3/packages/core/src/contract.ts) · [Storage key and ACL types](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.3/packages/sdk/src/storage.ts) · [Desktop service wiring](https://github.com/timeshiftsauce/CeruMusic/blob/v2.6.1/src/main/services/plugin/hostServices.ts)

## DLNA discovery and disconnect

Check `(await ctx.capabilities.get('devices')).methods` before using the desktop DLNA controls.
With a `devices.control` permission key, `await ctx.devices.refreshDlna(call)` waits for an active scan
and returns the DLNA outputs. `ctx.devices.list(call)` lists local and DLNA outputs without starting a scan.
Use the returned opaque ID with `ctx.devices.select(id, call)`. New hosts mark the active output
with `selected: true`. To return to local playback call `ctx.devices.disconnectDlna(id, call)` with
that DLNA ID. A stale ID returns false and leaves the currently selected device alone.
