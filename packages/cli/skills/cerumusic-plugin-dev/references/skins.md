# Player regions · 播放器皮肤

**Direction.** The host mounts the component for a declared region and supplies that region's typed state and actions. Use `ui.regions` for contributions and `ui.skins` to group regions into a selectable skin.

`player-skin` 的 `ui.regions` 将区域契约绑定到组件视图，`ui.skins` 把多个区域组合成一套皮肤。依需求只保留要替换的区域。修改封面时从 `src/Artwork.vue` 的 `useRegion('player.artwork')` 读取宿主提供的曲目和封面。逐字歌词、频谱、动画帧使用该区域提供的数据和 SDK 方法。自定义设置从渲染函数或 `computed` 中读取，让界面能响应用户的修改。

在有本地歌曲的澜音中打开播放页的「个性化」，选择该区域。验收时换一首歌、切换窗口大小、切回默认皮肤。若不显示，检查区域 ID 与版本、`ui.regions` 引用的视图及桌面是否实现该区域。普通页面和皮肤区域收到的上下文不同。[区域与组件用法](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/docs/REGIONS-AND-SKINS.md)

The SDK checks the mounted region name and contract version in `useRegion(name)`. Calling it in a sidebar or for a different region fails. `useFrame` uses the region's frame clock and unregisters on unmount. `useSpectrum` requires region props that actually include spectrum data. For lyric seeking, use the region's action with milliseconds. For theme or layout state, read the reactive region props of this instance.

**Verify.** Select the contributed artwork/lyrics in the player's personalization control, change track, resize, and switch back to the default. A visible sidebar exercises a different mount. [SDK region hooks](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/sdk/src/vue/index.ts) · [Artwork template](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/cli/templates/player-skin/ts/src/Artwork.vue) · [Desktop region preview](https://github.com/timeshiftsauce/CeruMusic/blob/v2.6.1/src/main/services/plugin/v3/regionPreview.ts)
