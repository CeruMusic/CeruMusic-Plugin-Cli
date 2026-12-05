# Plugin-to-plugin services · 两个独立插件共用接口

Use a service when one installed plugin owns an API and another plugin needs to call it. The provider's **manifest ID**, **service ID**, **service version** and **method name** are separate identifiers. A local action belongs to one plugin and is invoked by its own view.

**Provider fragment.** In provider `tutorial.catalog`, declare `{ "id": "labels", "version": "1.0.0", "methods": ["read"] }` in `manifest.provides.services`. Register the same service during Logic setup. The example uses one invented identifier.

```js
ctx.services.register('labels', {
  read(id) {
    return id === 'track-7' ? 'Fixture Seven' : null
  },
})
```

**Consumer fragment.** Give the reader its own manifest ID. Declare the action `read-label`. Add `{ "pluginId": "tutorial.catalog", "service": "labels", "version": "^1.0.0", "optional": true }` to `manifest.uses.plugins` and declare a permission with name `services.consume`, key `labels-read` and a reason. Grant this permission to the reader. Register the following Logic action.

```js
ctx.actions.register('read-label', async input => {
  const labels = await ctx.plugins.use('tutorial.catalog', 'labels')
  if (!labels) return 'Catalog unavailable'
  const label = await labels.read(input)
  return typeof label === 'string' ? label : 'Unknown track'
})
```

Use JSON at the service boundary. A handler can read `call.callerPluginId` and `call.operation` from its second argument. The version range applies to the service. A missing optional dependency permits a fallback. An unsatisfied hard dependency prevents normal activation. A permission refusal can reject the call and needs its own UI feedback. Reacquire the service after the provider is disabled or updated.

**Offline acceptance.** Put this configuration in the **consumer's** `ceru.config.json` (the CLI's development configuration):

```json
{"mockServices":[{"pluginId":"tutorial.catalog","service":"labels","version":"1.0.0","returns":{"read":"Fixture Seven"}}]}
```

Put these cases in `tests/services.json`, then run `npx --no-install ceru-plugin test-services` from the consumer project:

```json
[
  {"name":"read label","action":"read-label","input":"track-7","granted":true,"expect":"Fixture Seven"},
  {"name":"denied","action":"read-label","input":"track-7","granted":false,"error":"Permission denied: services.consume"}
]
```

The mock returns a constant per method. To test an absent optional provider, set `mockServices` to `[]` and run a separate case with `"granted": true` and `"expect": "Catalog unavailable"`. Restore the original cases and configuration afterwards. To verify the real provider's input handling, install both plugins and try `track-7` and an unknown ID, then disable the provider and expect `Catalog unavailable`. For a pure data-sharing request also consider [storage](desktop-services.md).

[Service types](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/sdk/src/plugins-api.ts) · [CLI test runner](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/cli/src/test-services.ts) · [Two-project desktop tutorial](https://ceru.docs.shiqianjiang.cn/guide/plugins/v3/services.html)
