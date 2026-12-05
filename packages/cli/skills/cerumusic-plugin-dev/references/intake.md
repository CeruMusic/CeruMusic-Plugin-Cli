# Intake and acceptance · 从需求到可验收的第一版

Start with a real user action. Ask a short question in the user's language and wait for the answer when it changes what must be built. If the user already supplied a failing plugin, inspect its manifest, scripts and reproduction before asking for information the project contains.

## Pick the next question · 按缺口追问

| What is still unknown? | A focused question | What the answer decides |
| --- | --- | --- |
| Only “make a plugin” | “你想让谁在澜音里完成哪件事？给我一个输入和你想看到的结果。” / “What should someone be able to do in CeruMusic? Give me one example input and the result you expect.” | Entry point and first acceptance example |
| “Add search” | “想把你自己的曲库加入澜音搜索，还是做一个侧栏页面搜索已经安装的音源？” | Provider or a consumer page, permissions and UI |
| “Import a playlist” | “用户粘贴的是分享链接、文本还是已有文件？导入后新建歌单，还是让用户选择已有歌单？” | Input parser and host import API |
| External platform or account | “可以提供接口说明、脱敏的成功与失败响应，或测试曲库吗？需要支持哪些登录状态？” | Real integration, account binding and what can be tested with fixtures |
| Existing installation or v2 support | “要兼容哪个桌面版本？现有用户的配置或歌单要怎样保留？” | Runtime target and upgrade acceptance |
| Release requested without destination | “准备发到哪个仓库或社区订阅？用户从哪个链接安装？” | Distribution channel, release owner and public verification |

Use only the relevant question. Leave implementation details with the agent when the user has no preference. Use Node.js 22.12+, the v3 scaffold and TypeScript for a new project unless the user or existing project specifies otherwise. Credentials, personal account exports and live signed URLs do not belong in a requirements message.

## Example decisions · 一个贯穿各阶段的例子

The user says they want to paste `ID|歌名|歌手` rows and create a local playlist. The first version can be specified as:

- **Entry and result.** From the existing import dialog, select the plugin, paste three rows, create one playlist.
- **Acceptance input.** Paste `101|晨光|林舟;102|晨光|许遥;101|晨光|林舟` into the single-line dialog. This example chooses the first occurrence of each ID and keeps both songs in that order. If the user only asks for deduplication, state the chosen identity and tie-break rule. Empty input creates no playlist.
- **Implementation.** Start with `importer`, return one page of metadata and mark the tracks as metadata-only. Local parsing needs no network grant. If playback is later requested, identify which stable provider can resolve those IDs.
- **Acceptance evidence.** Validate parsing with the three rows, build the JS, install it in an isolated test profile and import through the desktop dialog. A fixture verifies parsing. The desktop test verifies actual playlist creation and order.

For a different feature, replace this example with the user's actual data and success condition. Keep status to “agreed behavior, implemented behavior, tested behavior, remaining dependency”. A plan or a local file is sufficient unless the user requested separate specifications or release notes.
