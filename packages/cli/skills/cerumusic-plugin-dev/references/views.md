# Views and actions · 页面、动作与宿主音乐服务

**Choose the runtime first.** A `component` view can use the host's Vue/TDesign and `@shiqianjiang/ceru-plugin-sdk/vue`. A `web` view uses its own bundled code and Surface context. A `native` view returns a descriptor for the host to render. Match the existing manifest's view kind before selecting imports.

先看用户想从哪里进入功能。侧栏或设置页用 `manifest.ui.pages`。在已有页面加按钮用 `ui.slots` 中宿主支持的槽位。组件视图使用宿主注入的 Vue、TDesign 和音乐组件，`page-extension` 模板已经接好搜索页面和歌单按钮。普通 DOM、独立 React/Vue 应用用 `kind: 'web'`。已有静态站点选择 `web-dist`。由宿主绘制的声明式界面使用 `native`。

以 `page-extension` 的搜索页为例，沿下面的顺序能从一个侧栏入口找到负责业务的源码。

| 位置 | 在模板里找到什么 | 改动时核对什么 |
| --- | --- | --- |
| `manifest.ui.pages` | `mount: 'sidebar'`、`view: 'search'` | 同一个视图也可以给设置页复用。若写了 `when`，用满足条件的账号和音源测试 |
| `manifest.entry.views` | `id: 'search'`、`kind: 'component'`、`module: 'view.search'` | `module` 在顶层 `entries` 映射到 `src/Search.vue` |
| Vue 组件 | 从 `@shiqianjiang/ceru-plugin-sdk/vue` 导入 `useAction`、`useViewState` | 点击按钮调用 `useAction('search')` 返回的函数，处理等待、失败和空结果 |
| Logic | `src/index.ts` 中的 `ctx.actions.register('search', handler)` | 在 `manifest.provides.actions` 声明同名动作。在 handler 中验证输入、访问宿主服务并处理权限 |
| 视图刷新 | Logic 调用 `ctx.ui.views.setState('search', data)` | 第一个参数是 **view ID**。可序列化的展示数据供页面订阅。凭据和仅本轮有效的引用保存在 Logic |

需要保存用户偏好时，在动作里通过 `ctx.storage` 读写本插件的持久数据，首次打开或重进页面时从存储恢复。需要复用搜索结果发起播放时，可沿用模板的做法，在 Logic 保存 `key → ref` 映射，界面提交本轮条目的 key。切换查询后让旧 key 失效，避免点击旧结果播放另一首歌。可在侧栏和设置分别打开同一页，验证它们的状态和错误反馈。[带持久存储的计数器源码](https://github.com/timeshiftsauce/CeruMusic/tree/main/docs/public/plugins/v3/tutorial/counter)

## Search an installed source from a view · 从页面调用已有音源

1. In the view, call a declared action with serializable input. `useAction('search')` returns the callable function. In Logic, register the same action ID and accept `(input, operation)`. Use `ctx.music.sources()` to identify an available source.
2. The template calls `ctx.music.search(source.id, { query, kinds: ['track'], limit: 30, filters: {} }, { permissionKey: 'catalog', operation })`. The `catalog` key is declared as `music.read`. To enqueue, `ctx.music.enqueue([ref], 'end', { permissionKey: 'listen', operation })` uses a different declaration for `music.control`. Use the permission keys in the actual manifest.
3. Send UI data with `ctx.ui.views.setState(viewId, data)`. In a component, `useViewState()` exposes a readonly Vue ref. Read its `.value` inside a script. Vue templates unwrap it. To open a drawer with `ctx.ui.pages.open(pageId)`, declare an overlay `presentation` on the page's target view. An ordinary sidebar entry opens through the desktop navigation.
4. For a plain Web view, follow `defineSurface(ctx => { … })` and mount into `ctx.root`. The standalone Vue Web template mounts its own app and returns a cleanup callback. Test opening twice and closing, then test an empty result and revoked music control permission.

<a id="fixture"></a>

## Run a sidebar action · 可运行的页面与动作

1. Run `npx --yes create-ceru-plugin@3.0.1 fixture-page --template page-extension --lang js`. Enter `fixture-page` and run `npm install`.
2. Copy [the manifest](../examples/component-page/ceru.plugin.json) to the project root, [the action](../examples/component-page/index.js) to `src/index.js` and [the view](../examples/component-page/Sample.vue) to `src/Sample.vue`. The manifest maps only the two new entries. No network or music permissions are required.
3. Run `npm run typecheck`, `npm run build` and `npm run validate`, then add `dist/plugin.js` in desktop developer mode. Open **Fixture page** in the sidebar. Click **Show fixture label**. Expect **Test Tone 17**.

Trace the click in this order: the **page** is `sample-page`, the **component view** mounted there is `sample-view`, and the **action** called by the button is `sample-label`. Logic receives the action, calls `ctx.ui.views.setState('sample-view', { label: 'Test Tone 17' })`, and the Vue template reads `state.label` from `useViewState()`. If the action runs but the text is unchanged, inspect which view ID received the state.

**Source check.** [SDK Vue bridge](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/sdk/src/vue/index.ts) · [Web JS entry](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/cli/templates/web-surface/js/src/view.js) · [Page-extension Logic](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/cli/templates/page-extension/ts/src/index.ts) · [Desktop page and state routing](https://github.com/timeshiftsauce/CeruMusic/blob/v2.6.1/src/main/services/plugin/shared/DesktopPluginHost.ts) · [Strict-mode surface selection](https://github.com/timeshiftsauce/CeruMusic/blob/v2.6.1/src/renderer/src/components/PluginViewSurface.vue)

## Native lists, named routes and visibility · 原生列表与导航

- Use `kind: 'native'` for a list drawn by the desktop. The view's `module` names a **declared render action**. Inside Logic register that ID with `ctx.actions.register(id, defineNativeView(render))`. Import `defineNativeView` from the SDK. Return `{ type: 'page', sections: [...] }`. Section items carry resource refs. An `onOpen` action receives `{ ref }`. An `onPlay` action receives `{ ref, refs }`. The `connected-library` template shows a `playlist-section` page. A standalone `home-tab` is a page mount; provider-backed chart/playlist shelves are `ui.homeSections`. [Native view types](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/sdk/src/native-view.ts)
- To navigate to the search page, a Logic action can return `ctx.router.push({ name: 'search', query: { keyword: 'Fixture' } })`. The result is a boolean. Duplicate or cancelled navigation can return `false`. To open your plugin page, use `name: 'plugin-page'` with `params: { pluginId: ctx.plugin.id, pageId }`. Use a declared visible page ID. `ctx.router.current()` can return `null`. A `beforeEach` guard needs `navigation.intercept`; return `false` to cancel, a named target to redirect or nothing to allow navigation. Keep callbacks short and dispose listeners on shutdown. [Route validation](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/sdk/src/navigation.ts)
- For a conditional entry, check `when.loggedIn`, `when.selectedSource` or the declared predicate action. Provider `beforeSelect` decides whether selection may continue or requires login. Read the current selection with `ctx.entries.selection()`. When plugin-owned state changes a predicate's answer, call `ctx.entries.invalidate()`. Verify transitions both ways, including switching sources and signing out. [Manifest fields](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/sdk/src/manifest.ts) · [Desktop entry selection](https://github.com/timeshiftsauce/CeruMusic/blob/v2.6.1/src/renderer/src/services/pluginState.ts)
- For icons and assets, choose an ID from `ctx.icons.list()` / `ctx.assets.list()` or use your own declared resource. A packaged asset handle uses `{ kind: 'asset', id }`. A manifest asset icon uses `{ kind: 'asset', resource }`. Use scoped component CSS for styles limited to your view. For a requested `ui.styles` contribution verify the declared scope and that the target host actually applies it. For Logic built-ins, check `BuiltinModules` before calling `ctx.modules.require(name)`. [Built-in module names](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/sdk/src/modules.ts)

## 页面、插槽与常驻视图（桌面 2.7.0）

通过侧栏打开的 V3 插件页按插件 ID 和页面 ID 保留最近四个页面实例，再次进入时可继续使用原页面的输入和滚动位置。插件停用、页面被移除或缓存被淘汰时实例会释放。Web 页面使用会话独立的 `ceru-plugin://` 来源，可直接判断 `isSecureContext` 和使用浏览器 Web Crypto；业务配置仍应保存到父插件的 `ctx.storage`，再由动作读取。

`ui.slots` 可在播放器操作区 `player.actions`、发现页标题区 `home.header` 和设置页 `settings.sections` 展示组件视图。确实需要随宿主常驻的组件可声明 `{ "id": "observer", "slot": "host.resident", "mode": "append", "view": "observer-view" }`。该视图隐藏且不接收用户输入，受已有的插槽容量和严格模式约束。每个实例应在卸载时解除订阅并停止计时器。
