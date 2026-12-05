# Logic HTTP and permissions · 逻辑层联网与授权

Use the host HTTP APIs for Logic requests. Read the upstream contract separately. A successful HTTP response can still report an application error or return content with a different shape.

| API | Input | What the caller receives |
| --- | --- | --- |
| `ctx.http.create(options).get(path, options)` | Client can supply `baseURL`, declared `permissionKey` and `requestPermission`. Pass the callback's `operation` to the request. | Parsed payload directly. Use TypeScript `unknown` when the upstream schema is unverified. |
| `client.request(path, options)` | Per-request `query`, headers and one of `json`, `form`, `body`. Set `throwHttpErrors: false` when you need to inspect a non-2xx status. | `{ status, headers, data }`. The client normally throws `HttpError` for a non-2xx response. |
| `ctx.http.request(options)` | Absolute `url`, `permissionKey` and `operation` for the active operation. Pass an account's credential handle if the request is bound to that account. | `{ status, headers, body }`. Inspect status and validate `body` before mapping it to a plugin result. |

<a id="fixture"></a>

## Run a request end to end · 可运行的 HTTP 音源

1. Run `npx --yes create-ceru-plugin@3.0.1 fixture-catalog --template source --lang js`. Enter `fixture-catalog` and run `npm install`.
2. Copy [ceru.plugin.json](../examples/http-source/ceru.plugin.json) to the project root, [index.js](../examples/http-source/index.js) to `src/index.js` and [mock-catalog.mjs](../examples/http-source/mock-catalog.mjs) to the project root. The first two replace template files. The third is a Node program run by the developer, outside plugin Logic.
3. From the project root, start `node mock-catalog.mjs` in one terminal. Leave it running. Open `http://127.0.0.1:47831/tracks?q=Test%20Tone%2017&take=1` in a browser. This fictional API returns:

   ```json
   {"rows":[{"key":"fixture-a","label":"Test Tone 17","creator":"Fixture A"}],"after":"1"}
   ```

   Append `&after=1` for `fixture-b` and no `after`. Searching `q=unknown` returns `{"rows":[]}`. If the port is in use, run `node mock-catalog.mjs 47832`, update `config.apiOrigin` and rebuild with the new port.
4. In another terminal, run `npm run typecheck`, `npm run build` and `npm run validate`. Add the resulting `dist/plugin.js` in desktop developer mode. In plugin permissions grant **both** the HTTP declaration `catalog-http` and private-network declaration `catalog-local`. In the desktop search select **Fixture catalog**. Searching **Test Tone 17** should show both artists, **Fixture B** only the second, and **unknown** an empty result. Stop the fixture with Ctrl+C when finished.

| Stage | This example's contract |
| --- | --- |
| Desktop → plugin Logic | `tracks.search(request, operation)` receives `query`, `limit` and optional `cursor`. |
| Logic → example service | `client.get('tracks', { query: { q, take, after }, operation })` uses the declared permission key. The returned payload has `rows` and optional `after`. |
| Example service → CeruMusic | `row.key → ref.id`, `row.label → title`, `[row.creator] → metadata.artists`, `body.after → nextCursor`. The adapter attaches its own plugin/provider IDs and sets `playable: false`. |

For a real service replace this row mapping only after checking its documented payload, error response and cursor semantics. Use its documented endpoint and declare the permissions needed for that destination. The loopback grant in this fixture exists because the Node server is on the user's machine.

**Check the built Logic without a desktop.** With the fixture server still running, copy [check.mjs](../examples/http-source/check.mjs) to the npm project root and run `node check.mjs` there after the build. It invokes the packaged provider in Core's Node worker, sends real loopback requests and tests denial with a simulated permission decision. The desktop's permission dialog and search UI require the desktop step above.

**Permission flow.** The client checks `ctx.permissions.query({ key })`. With `requestPermission: true` it can request a grant in the `prompt` state using `operation.userIntent`. Handle denial and revoke without repeatedly prompting. The desktop authorizes the declared key against `network.request` at call time. Localhost and private-network requests require the additional granted `network.private` capability. Binding a credential has its own permitted HTTPS origin. [Account-specific rules](accounts.md)

**Cancellation and diagnostics.** Pass the original `operation` through async helpers. The client checks `operation.signal` before authorization and after the request. On query or account changes, only publish results for the active request. Log method, status and sanitized origin when needed. Keep credential handles, cookies, headers and signed query strings out of view state and diagnostics.

**Verify.** Test an empty but well-formed page, a non-2xx status, a malformed payload and cancellation. When targeting a desktop with binary HTTP support, `responseType: 'arraybuffer'` selects binary data on the low-level response's `body`. Respect the target host's binary size limit and use its media pipeline for full audio.

**Source check.** [HTTP client, authorize and request](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/sdk/src/http.ts) · [Host dispatch and deadlines](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/core/src/dispatch.ts) · [Desktop HTTP handler](https://github.com/timeshiftsauce/CeruMusic/blob/v2.6.1/src/main/services/plugin/shared/DesktopPluginHost.ts) · [Credential origin checks](https://github.com/timeshiftsauce/CeruMusic/blob/v2.6.1/src/main/services/plugin/accounts/requestBinding.ts)

<a id="sockets"></a>

## WebSocket and Socket.IO · 实时连接

First ask which protocol and event schema the service specifies. Native WebSocket connects with `kind: 'websocket'`, receives text on `message` and sends with `socket.send`. Socket.IO connects with `kind: 'socket.io'`, an HTTP(S) origin and the service's documented path. Its event callbacks receive an array of arguments. The SDK's native WebSocket has no automatic reconnect; Socket.IO supports bounded reconnection.

**Logic fragment.** Inside a user-triggered connection action, take `endpoint` from the authorized service's configuration and `operation` from the current handler. Declare and grant `network.socket` under key `live-feed`. A private destination also needs the target desktop's private-network grant.

```js
const socket = await ctx.sockets.connect({
  kind: 'websocket', url: endpoint, permissionKey: 'live-feed', operation,
})
const off = socket.on('message', payload => {
  if (payload === 'fixture-ready') ctx.log.info('Fixture ready')
})
ctx.effects.add(async () => {
  await off()
  await socket.disconnect()
})
```

When the button can run more than once, keep the active connection and its cleanup in Logic. Reuse or close it before starting another connection. Test the agreed payload, disconnect, revoke permission and reopen the page. Confirm one delivery per event. [SDK socket signatures](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/sdk/src/sockets.ts)
