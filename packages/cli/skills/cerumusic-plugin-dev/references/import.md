# Playlist import · 歌单导入

| Trigger | Caller and return shape | Ownership |
| --- | --- | --- |
| User pastes a playlist link or text into the host import dialog | Desktop calls `getTracks({ value, cursor, limit }, operation)`. Return a page of track entities with optional `name` and playlist metadata. | Desktop fetches subsequent pages and creates the playlist. |
| Plugin already has the tracks and asks to add them to a library playlist | Logic calls `ctx.library.playlists.import({ items, requestId, permissionKey, operation, ... })`. Read `{ cancelled, added, skipped, target? }`. | An omitted `target` lets the host offer its destination picker. Reuse `requestId` only for retries of the same batch. |

`importer` 模板向宿主提供取数逻辑。在 `provides.importers` 声明 ID，用 `ctx.playlistImporters.register(id, { getTracks })` 注册。要出现在桌面歌单页的「选择导入方式」里，另外在 `manifest.ui.menus` 声明 `slot: "playlist.import"`，将 `commandId` 指向已声明且注册的 action。用户点击菜单后，由 action 调用 `ctx.ui.playlistImport.open({ importerId: id })` 打开单行输入框。下面的完整示例接好了这两端。

`getTracks(request, operation)` 从 `request.value` 取得输入，使用 `request.limit`、`request.cursor` 分页，返回 `{ name, items, nextCursor?, totalEstimate? }`。在真实歌单中按资源身份识别重复项，保留原有顺序。粘贴导入流程由宿主根据返回的数据创建歌单并写入曲目。

原模板可粘贴 `晨光，夜行，晨光`，应依次得到「晨光」「夜行」。接入真实曲库后，再测试跨页边界、同名不同 ID 和不支持的链接。若插件已有一批曲目，要让用户选目标歌单，另查 `ctx.library.playlists.import` 的 `requestId` 与取消结果。[歌单导入](https://github.com/timeshiftsauce/CeruMusic/blob/main/docs/guide/plugins/v3/importer.md)

**Desktop 2.6.1 behavior.** The song-list paste dialog uses a single-line input. Its loop requests 100 items per page and uses `pluginId`, `providerId` and `id` together as the map key. The separate playlist-tools path keys by serialized ref. Both stop on a repeated nonempty cursor and skip creation when there are no tracks. Keep the ref stable across pages and omit `nextCursor` on the last page. Enforce a first-occurrence rule in the importer because a later map entry can replace an earlier value. [Song-list dialog and import loop](https://github.com/timeshiftsauce/CeruMusic/blob/v2.6.1/src/renderer/src/views/music/songlist.vue)

<a id="fixture"></a>

## Run the text importer · 可运行的本地导入器

1. Create the practice project with `npx --yes create-ceru-plugin@3.0.1 fixture-import --template importer --lang js`. Enter `fixture-import` and run `npm install`.
2. Copy [the manifest](../examples/importer/ceru.plugin.json) to the project root and [the parser and registration](../examples/importer/index.js) to `src/index.js`, replacing those two template files. The manifest's placeholder shows the input format. This example uses no music files or network permissions.
3. Run `npm run typecheck`, `npm run build` and `npm run validate` from that project. In desktop developer mode add the fresh `dist/plugin.js`. Open the song-list import dialog and select **Fixture text import**. Paste this single line and submit.

   ```text
   101|晨光|林舟;102|晨光|许遥;101|晨光|重复记录
   ```

4. Expect a new **Fixture playlist (导入)** containing two metadata-only tracks ordered 林舟, 许遥. Both titles are 晨光. The repeated ID 101 keeps its first artist. Submit `101|晨光` separately and expect a format error. For a direct callback test, give `getTracks` the original input with `limit: 1`: the first page returns ID `101` and cursor `"1"`, the second returns `102` and omits the cursor.

Here `|` separates fields and ASCII `;` separates records. The parser also accepts newline-delimited records in direct calls. A title containing one of the delimiters needs an agreed escaping rule or a different input format.

**Check the built Logic without a desktop.** Copy [check.mjs](../examples/importer/check.mjs) to the scaffold's root, then run `node check.mjs` there after the build. It loads the packaged JS in Core's Node worker and checks pagination, row order, same-title IDs, malformed input and empty input. Creating a playlist in the desktop is a separate acceptance step.

**Source check.** [PlaylistImporterImplementation and LibraryAPI](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/sdk/src/library.ts) · [Core importPlaylist](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/core/src/index.ts) · [Desktop paste and import loop](https://github.com/timeshiftsauce/CeruMusic/blob/v2.6.1/src/renderer/src/services/playlistTools.ts)
