# Local HTTP and media pipelines · 提供本机服务与处理音频流

For an outgoing API request use [Logic HTTP](network.md). To receive a local HTTP request, use `ctx.server.serve(handler, options)` in v3 sandbox Logic, or a declared sandbox server entry. One plugin can own one active listener. A Node server entry for Node-API or Node-specific libraries has a separate runtime and consent flow. Check the [runtime selection table](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.2/docs/SERVER-AND-STREAMS.md) before choosing that entry. A WebAssembly calculation can run directly in ordinary Logic.

**Sandbox JS/TS fragment inside async setup.** Declare and grant `{ "key": "local-status", "name": "network.serve", "reason": "Provide a local fixture status page" }` in `manifest.uses.permissions`. This synthetic listener serves a single public string.

```js
const server = await ctx.server.serve(request => {
  if (request.method === 'GET' && new URL(request.url).pathname === '/status') {
    return new Response('fixture ready')
  }
  return new Response(null, { status: 404 })
}, { permissionKey: 'local-status' })
ctx.effects.add(() => server.close())
ctx.log.info('Fixture status endpoint', { url: new URL('/status', server.url).href })
```

Open the reported URL and expect `fixture ready`. Another path should return 404. Disable the plugin and verify the listener closes. The default bind address is loopback and the host allocates the port. LAN service requires `lan: true` and a matching `network.serve.lan` grant. An outgoing private-network grant is a separate capability.

**Phone access with Core 3.0.2 or newer.** Declare a second permission with key `phone-lan` and name `network.serve.lan`. After the user grants both permissions, pass `{ lan: true, permissionKey: 'local-status', lanPermissionKey: 'phone-lan' }` to the same listener. Display `(server.lanUrls ?? []).map(origin => new URL('/status', origin).href)` before connecting a phone. The origins are IPv4 interface addresses with the bound port. Choose the interface on the phone's network. A loopback listener or unavailable interface list yields an empty array. Older hosts can omit the field; show the actual `server.port` with instructions for entering the computer's LAN IP. Verify the phone can open `/status`, then restart in loopback mode and verify no phone addresses are offered.

**Audio delivery.** The official `encrypted-source` JS/TS templates generate their own short WAV fixture. A resolver can return an ordinary URL, a supported `stream.decrypt` description, or the ID of a registered custom `stream.transform`. The stream specification selects one transformation. `contentLength`, when supplied, describes output bytes including audio headers. For a custom transform check the actual offset, per-request state, cancellation and disposal. Exercise the first play, a seek with a range request and completion of a download when the plugin promises that behavior. A successful `/status` request only exercises HTTP.

**Node-specific dependency.** If the user's library needs Node APIs, follow the trusted server entry in the runtime selection guide. `manifest.entry.server.runtime` is `"node"`; the Node entry uses `ctx.server.listen` and requires explicit `runtime.trusted` consent. A normal sandboxed Logic entry remains separate. For a Node-API binary, map each supported platform/architecture under `manifest.entry.native[].platforms` to a bundled resource and load its declared name with `ctx.native.load` in the Node entry. Test each platform you advertise using the matching binary. A portable `.wasm` uses the [WASM resource API](wasm.md).

[Sandbox server API](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.2/packages/sdk/src/server.ts) · [Stream types and validator](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.2/packages/sdk/src/streams.ts) · [WASM exercise](wasm.md) · [Desktop media tutorial](https://ceru.docs.shiqianjiang.cn/guide/plugins/v3/servers.html)
