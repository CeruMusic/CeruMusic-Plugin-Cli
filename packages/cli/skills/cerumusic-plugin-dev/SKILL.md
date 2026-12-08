---
name: cerumusic-plugin-dev
description: >-
  Guide CeruMusic (澜音) plugin authors from requirements through implementation, desktop acceptance and release. Use for creating, debugging, upgrading or publishing plugins. 用于澜音插件需求梳理、音源与界面开发、调试验收、迁移和上线。
---

# CeruMusic plugin development · 澜音插件开发

Use the user's language for questions, plans, UI copy and handoff. Keep SDK identifiers, error strings, commands and units verbatim. Preserve the project's JavaScript or TypeScript. Resolve all links from this installed skill folder.

A plugin project contains the author's source and `ceru.plugin.json`. The CLI compiles it to an installable JS file. The SDK defines the functions an author can call or register. The desktop (“host”, 宿主) loads that file, grants permissions and supplies data to Logic and views. Edit examples in a new plugin project so the installed skill can be reused.

## Development workflow · 从想法到上线

1. **Ask what to build / 了解需求。** When the request is only “帮我做一个插件”, ask: “你想给谁做什么插件？用户会从澜音哪里操作，输入什么，最后应该看到什么？可以举一个例子。” Use the answer to identify missing decisions that change the design. Reuse information already provided. For an existing project, inspect its manifest, source and scripts first. [Intake questions and examples](references/intake.md)
2. **Define acceptance / 定义验收。** Restate the first usable version in a few lines: user entry point, data source, expected result for one concrete input and behavior for an empty, denied or failed operation. Identify target desktop and any real service needed. If two designs give different user experiences, resolve that choice. Otherwise proceed on a stated, reversible assumption.
3. **Trace one feature / 跑通最小功能。** Choose a template from the table below. Match the manifest declaration, SDK signature, runtime registration and actual desktop caller. For a new project, build one working user journey first. For an existing project, preserve published IDs and data. Use stable test input. A sample response can exercise mapping while access to the actual service is pending. Label that boundary.
4. **Implement and refine / 实现与迭代。** Add the remaining agreed behavior. Test the relevant edge cases as you add them, such as duplicate IDs, page boundaries, stale search results, cancelled login or revoked permissions. Use a real upstream contract for external fields. If the interface or the service is unavailable, say exactly what input or capability is missing and continue independent work.
5. **Verify on the target / 验收。** Run the project's relevant checks, build and validate the exact JS. Load it in the target desktop when available, exercise the original acceptance example and repeat through ordinary installation. For an update, test existing data with the same plugin ID. Record what actually happened. Fix and retest failed acceptance steps. [Verification and troubleshooting](references/verification.md)
6. **Deliver or publish / 交付与上线。** Follow the requested destination. A local prototype ends at the tested artifact path. For a release, prepare the final bytes, version, permissions, installation steps and test record. When the author has specified a channel and authorized publication, publish there and verify what an end user actually downloads. If the channel is unspecified, present the ready artifact and ask whether to use an author release, the community catalog or private distribution. Report a pending review or unavailable desktop test precisely. [Release and post-publication checks](references/release.md)

Follow the user's scope. For “只讲 API / explain this API”, answer the question with a relevant fragment. For a narrowly scoped fix, start at the first unfinished stage and deliver the requested fix. Respect the user's chosen stack, input format, milestones and distribution channel. Keep the active acceptance example and next unverified step in the conversation. A clear request can proceed immediately.

## Route the task · 按任务选读

Read the row for the current step. Open another reference when the user journey needs it. Linked code uses CLI/SDK 3.0.1 and desktop 2.6.1 as a reference. Check the installed dependencies and target desktop before using a different version's API.

| User action / 用户动作 | Template or entry | Read for the contract |
| --- | --- | --- |
| Create an independent project, change a manifest or diagnose a build / 建工程、清单、构建 | Existing project first. New projects use the official scaffold | [Project and build](references/project.md) |
| Supply tracks, resolve playback, return lyrics / 提供音源、播放地址、歌词 | `source` | [Provider](references/provider.md) |
| Browse playlists/charts, choose a quality, convert lyrics, share a track / 歌单、榜单、音质、歌词转换、分享 | Provider, converter or share entry depending on caller | [Music contracts](references/music-features.md) |
| Call an external API from Logic / 联网、权限、取消 | Add to the active feature | [HTTP and permissions](references/network.md) |
| Receive socket messages or serve local HTTP/audio / 实时连接、本机服务、音频流 | Logic, or `encrypted-source` for the complete media exercise | [Sockets](references/network.md#sockets) · [Local servers, phone access URLs and streams](references/servers.md) |
| Embed a WebAssembly module or transform audio bytes / 嵌入 WASM、自定义音频流变换 | v3 Logic with a bundled resource. For media transforms see `encrypted-source` | [WASM packaging, API and runnable example](references/wasm.md) |
| Connect a user account, read personal collections / 登录、收藏 | `connected-library` or `account-qrcode` | [Accounts](references/accounts.md) |
| Accept a pasted playlist or import existing items / 歌单导入 | `importer` or `ctx.library.playlists.import` | [Import](references/import.md) |
| Use the desktop player, favorites ("我的喜欢" / `isLiked` / `contains` / `getCurrent`), queue, files, storage or other host services / 控制宿主、查询当前或任意歌曲喜欢状态、选文件、保存偏好 | A Logic action behind the user entry point | [Desktop services and storage](references/desktop-services.md) |
| Expose named AI tools (`provides.aiTools`), contribute `SKILL.md` skills (`provides.aiSkills`), or invoke Host AI APIs & encapsulated UI (`ctx.ai.*`) / 双向 AI 集成：向宿主 AI 提供具名工具与 Skill，或直接调用宿主封装好的 AI API 与流式弹窗/Copilot UI | v3 Logic (`ctx.aiTools.register` / `ctx.ai.*`) | [AI Agent tools, skills and Host AI services](references/ai-agent.md) |
| Share an API between independently installed plugins / 插件间服务与依赖 | Provider and consumer projects | [Service contract and offline CLI test](references/plugin-services.md) |
| Import/select a child script / 子插件兼容与管理 | `guest-adapter` with parent Logic and Guest bootstrap | [Guest adapter](references/guests.md) |
| Open a sidebar, settings page or slot, including a page that searches installed sources / 页面、按钮 | `page-extension`. Standalone Web UI uses `web-surface`, `vue`, `vue-tsx`, `react` or `web-dist` | [Views and actions](references/views.md) |
| Replace artwork, lyrics or background in the player / 播放器皮肤 | `player-skin` | [Regions and skins](references/skins.md) |
| Intercept an operation or observe its outcome / 播放规则、事件 | `playback-hook` | [Hooks and events](references/hooks.md) |
| Maintain v2, migrate to v3 or retain old settings / 迁移、升级 | Existing project | [Migration and lifecycle](references/migration.md) |
| Investigate a failed build or desktop preview / 桌面排错、交付 | Current output file | [Verification](references/verification.md) |

For a v3 API outside these examples, check its parameter and return types in the project's installed SDK, then the target desktop's availability and implementation. The [desktop API method index](https://ceru.docs.shiqianjiang.cn/guide/plugins/v3/methods.html) groups the public methods by task. Resolve version differences against the installed SDK and host before offering code.

## Learn by running one example · 选一个例子照着做

Each walkthrough names the scaffold, files to copy, user action and expected result. Use an empty example project. Keep identifiers in an existing plugin when adapting the pattern.

- [Paste three records, get two tracks](references/import.md#fixture) uses the [original importer](examples/importer/index.js).
- [Call a local HTTP API](references/network.md#fixture) shows both sides of the request, including the [Node fixture](examples/http-source/mock-catalog.mjs) and [provider adapter](examples/http-source/index.js).
- [Click a sidebar button](references/views.md#fixture) connects a [Vue component](examples/component-page/Sample.vue) to [Logic](examples/component-page/index.js) through a declared action.
- [Count PCM frames in WASM](references/wasm.md) includes the original WAT, the compiled module and a desktop button with a known result.
- [Map QR login states](references/accounts.md#fixture) separates an SDK fragment from upstream pseudocode.

All example records are invented. The original examples include their [MIT notice](examples/LICENSE). Preserve that notice when redistributing copies or substantial portions. For a real integration, use the authorized API specification or redacted sample responses for success, empty and failure cases. Preserve field names, value types, units and pagination. Replace identities and private values with synthetic ones. Treat fixture routes and pseudocode helpers as local example contracts. If a field is unknown, ask for the specific evidence before implementing its mapping. Use original or licensed media, lyrics and artwork for tests and check redistribution rights before bundling them.
