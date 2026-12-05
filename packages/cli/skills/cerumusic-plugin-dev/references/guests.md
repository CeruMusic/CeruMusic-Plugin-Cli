# Guest adapters · 子插件导入、握手与切换

Use `guest-adapter` when the user wants to import a child plugin in an explicitly supported format. For a reusable API exposed by another independently installed CeruMusic plugin, use [plugin services](plugin-services.md).

1. Scaffold with `npx --yes create-ceru-plugin@3.0.1 guest-example --template guest-adapter --lang js`. The parent Logic owns the management UI. `provides.guestAdapters[].id` is the adapter ID (`example-script` in this scaffold). Its `bootstrap` module maps through `entries` to the Guest entry. Keep the starter's `guestPolicy` and declare only the capabilities implemented.
2. In the Guest entry, register handlers and call `ctx.ready({ providers })` with the actual providers. Each advertised protocol must belong to the adapter's `projectableProtocols`. A metadata-only handshake can use an empty providers array. Put the following original example in `src/guest.js`.

   ```js
   import { defineGuestAdapter } from '@shiqianjiang/ceru-plugin-sdk'

   export default defineGuestAdapter(ctx => {
     ctx.handle(async method => {
       if (method === 'fixture-label') return 'Fixture child'
       throw new Error('Unsupported guest method')
     })
     ctx.ready({ providers: [] })
   })
   ```

3. **Parent Logic fragment.** In `manifest.provides.actions`, add `{ "id": "try-child", "title": "Try child file" }`. Add `"onCommand:try-child"` to `manifest.entry.logic.activation`. Put the following handler inside the existing `definePlugin` setup in `src/index.js`. The host handles file selection and consent. The selected child's ID comes from the import result.

   ```js
   ctx.actions.register('try-child', async (_input, operation) => {
     const child = await ctx.guests.import('example-script')
     if (!child) return 'Cancelled'
     await ctx.guests.select(child.id)
     return ctx.guests.invoke(child.id, 'fixture-label', null, operation)
   })
   ```

4. Copy [the settings page](../examples/guest-adapter/settings.js) to `src/settings.js`. Save [frame-label.guest.js](../examples/guest-adapter/frame-label.guest.js) as a separate file to select later. This child contains only an original metadata header. The bootstrap in step 2 implements the label response. In the project run `npm install`, `npm run typecheck`, `npm run build` and `npm run validate`.
5. Install and enable the parent's `dist/plugin.js`. Grant `guests.manage` for import/selection and `guests.run` for invocation. Open its settings and click **Try child file**. Cancel the picker and expect **Cancelled**. Click again, select `frame-label.guest.js` and approve the import. Expect **Fixture child** next to the button. If the button is missing, check that the settings page's `view` resolves to the Web module built from `src/settings.js`. [Views and actions](views.md)
6. For a management UI, test switching between two distinct children, `select(null)` and removal. Read `ctx.guests.list()` for state, errors and selection after changes. A working label exercises only this method. Advertise search, playback and quality levels after testing each one. Network approval for a child follows its own policy and user grant.

[Guest SDK](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/sdk/src/guests.ts) · [Template declarations](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/cli/templates/guest-adapter/js/ceru.plugin.json) · [Desktop Guest dispatch](https://github.com/timeshiftsauce/CeruMusic/blob/v2.6.1/src/main/services/plugin/v3/V3PluginHost.ts)

## 选择 Guest 执行环境（工具链 3.1.0）

在 `provides.guestAdapters[]` 中设置 `executionProfile`。省略时使用 `node-vm`。需要 DOM 的适配器可以声明 `"executionProfile": "renderer"`；桌面 2.7.0 会在独立、无 Node 权限的浏览器窗口中运行已导入的脚本。没有注册该环境的宿主会返回明确的启动错误。适配器可读取 `ctx.host.hostKind`、`ctx.host.origin` 和 `ctx.host.isSecureContext`，浏览器环境使用实际文档的来源与安全状态。联网继续通过 Guest 的授权接口。

若需由父插件处理部分工作，先在 `provides.actions` 声明动作，在该适配器的 `pluginActions` 中列出开放的动作 ID，并在 `guestPolicy.allowedCapabilities` 添加 `plugin.invoke`。首次调用另行申请当前子插件的授权。例如，适配器可以调用 `ctx.invokeHost('plugin.invoke', { action: 'lookup', input: { id: '42' } })`。父插件的 `lookup` 收到 `{ guestId, input }` 和本次动作的操作上下文。父插件应校验输入，并只返回此子插件需要的数据。用户可以在子插件的权限设置中撤销授权。

在桌面「设置 → 插件 → 查看日志」展开「运行状态」，刷新后可以看到子插件状态及最近 20 次调用。网络请求只展示来源，调用记录保存在当前运行实例的内存中。
