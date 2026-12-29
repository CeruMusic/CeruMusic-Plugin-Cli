# Catalog provider · 音源、解析与歌词

**Direction.** Desktop → `ctx.providers.register(id, { tracks })` → one typed result. Implementing `tracks.search` reads your catalog. Implementing `tracks.resolve` resolves one selected track and quality. A page that consumes an installed catalog follows [Views](views.md).

在 `manifest.provides.providers` 声明 Provider ID 和协议，在 Logic 用同一个 ID 调用 `ctx.providers.register`。澜音自带搜索页可以直接消费 Provider。以 `source` 模板的 `catalog` 为例，按已实现功能保留下列协议。

| 协议 | 实现 | 返回给宿主 |
| --- | --- | --- |
| `music.search@1` | `tracks.search(request, operation)` | `{ items, nextCursor? }`，每项有稳定引用、标题和展示数据 |
| `music.resolve@1` | `tracks.resolve(ref, quality, operation)` | 成功为 `{ ok: true, url }`，资源不可用时返回 `ctx.playback.failure({ code, message })` |
| `music.lyrics@1` | `tracks.lyrics(ref, operation)` | `{ format: 'crlyric', version: 1, track: ref, offsetMs: 0, lines }`，行和逐字时间均为毫秒 |

例如，要交付一个只搜索本地曲目的插件，在 `source` 工程的清单里保留 `catalog` 和 `music.search@1`，保留逻辑模块映射，移除演示的 `hello` 动作、`onCommand:hello` 激活项和无关的首页栏目。以下示例可直接替换 TS 或 JS 模板的逻辑入口。搜「晨光」应返回两条，搜「许遥」只返回一条。

```ts
import { definePlugin } from '@shiqianjiang/ceru-plugin-sdk'

const songs = [
  { id: 'morning-lin', title: '晨光', artist: '林舟' },
  { id: 'morning-xu', title: '晨光', artist: '许遥' },
]

export default definePlugin((ctx) => {
  ctx.providers.register('catalog', {
    tracks: {
      async search({ query, limit, cursor }) {
        const keyword = query.trim().toLowerCase()
        if (!keyword) return { items: [] }
        const matches = songs.filter(song =>
          [song.title, song.artist].some(value => value.toLowerCase().includes(keyword))
        )
        const start = Number(cursor ?? 0)
        if (!Number.isSafeInteger(start) || start < 0 || limit < 1) return { items: [] }
        const page = matches.slice(start, start + limit)
        const end = start + page.length
        return {
          items: page.map(song => ({
            ref: { pluginId: ctx.plugin.id, providerId: 'catalog', kind: 'track', id: song.id },
            title: song.title,
            metadata: { artists: [song.artist] },
            playable: false,
            capabilities: [],
          })),
          ...(end < matches.length ? { nextCursor: String(end) } : {}),
        }
      },
    },
  })
})
```

接入真实曲库时按调用顺序处理数据。

1. 搜索时验证响应再映射 `items`。用平台稳定歌曲 ID 区分同名曲目。私有库的引用绑定本插件，账号私有资源（如私人云盘、仅限该连接访问的私有对象）不写 `scope` 并另带 `connectionId`。同平台各插件都认识的公共标准歌曲 ID（即使是从个人歌单或每日推荐接口读出）都应使用 `scope: 'provider'` 并**省略 `connectionId`**——切勿在已声明 `scope: 'provider'` 的曲目引用上再挂载 `connectionId`（`assertResourceRef` 禁止两者并存）。跨插件路由时目标解析器只能依赖公共引用字段。
2. 把宿主的 `limit`、`cursor` 映射到服务分页。首次搜索从第一页开始，有下一页才返回新的 `nextCursor`，最后一页省略。快速换词、换来源或换账号时丢弃旧查询的迟到结果。用同名不同 ID 的两首歌检查去重和排序。
3. 点播时再用 `ref.id` 和请求音质换取该首歌的可播放地址。`metadata.qualities`、清单里的音质和解析器接收的音质应使用相同标识。时长填毫秒，已知文件大小填字节。失败时给出原因，例如本地演示缺少试听文件可返回 `ctx.playback.failure({ code: 'UNSUPPORTED', message: '此曲仅提供元数据' })`。
4. 返回歌词时保留同一个 `ref`，无歌词时返回空 `lines`。用已知音频核对时长、实际播放内容、逐行切换时间和拖动进度后的同步。

## Desktop call path · 宿主实际传参

- The desktop search adapter translates the UI keyword into `{ query, kinds: ['track'], filters: {}, cursor, limit }`. Core appends the `operation` argument. Return `Page<ContentEntity>` with `items` and a string `nextCursor` when there is another page. The desktop converts it to its own `list` and `total` fields **after** the plugin call. An upstream numeric page or offset belongs in the provider adapter.
- `MusicTrack` requires `metadata.artists: string[]`; unknown artists can use `[]`. A public track may omit `pluginId` with `scope: 'provider'`. A private ref requires its owner. Desktop normalization can drop private `data` and choose a different resolver for a public track. Use metadata fields for display and a canonical platform ID for cross-plugin playback.
- Core calls `tracks.resolve(ref, quality, operation)`. When an optional business argument is missing, Core pads its slot with `undefined` before appending `operation`. The success type has `url` and optional `requestHeaders`, `expiresAt`, `stream`. Supply the actual media URL and a valid result. An HTTP 200 or a nonempty URL alone cannot verify the returned audio. For a failed result the desktop reads `result.error.message` and its recovery mode.
- For a sample with two same-title IDs, test by title, then by artist, then at `limit: 1` until the cursor ends. For playback test a known media item at a supported quality and an unavailable item. For external HTTP read [HTTP and permissions](network.md).

**Source check (3.0.1 / 2.6.1).** Follow `TrackProvider` and `ResolveResult`, then `PluginCore.invokeProvider` and the desktop search adapter. For identity follow `normalizeAppTrackRef` and `targetAppTrackRef`. [SDK types](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/sdk/src/index.ts) · [Result validators](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/sdk/src/music.ts) · [Core dispatch](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/core/src/index.ts) · [Desktop search](https://github.com/timeshiftsauce/CeruMusic/blob/v2.6.1/src/main/services/musicSdk/service.ts) · [Desktop references](https://github.com/timeshiftsauce/CeruMusic/blob/v2.6.1/src/common/pluginMusic.ts) · [Desktop playback](https://github.com/timeshiftsauce/CeruMusic/blob/v2.6.1/src/main/services/plugin/shared/DesktopPluginHost.ts)
