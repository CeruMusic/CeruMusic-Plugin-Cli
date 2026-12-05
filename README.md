# Ceru Music Plugin Tooling

## 安装和使用澜音插件开发 Skill（可复制提示词）

先用 Codex 或 Claude Code 打开自己的插件工作目录（可以是空目录）。下面两段分别粘贴到助手对话框。安装需要 Node.js 22.12 或以上、npm 和网络连接。

**① 安装提示词**　发给当前助手，让它执行安装并检查文件。

```text
请在当前工作目录为你自己安装澜音插件开发技能 cerumusic-plugin-dev，安装范围选当前项目。
如果你是 Codex，执行下面这条命令。如果你是 Claude Code，把命令里的 --agent codex 换成 --agent claude-code 再执行。
npx --yes skills add CeruMusic/CeruMusic-Plugin-Cli --skill cerumusic-plugin-dev --agent codex -y
安装后，打开已安装的 SKILL.md，告诉我实际路径，并确认同目录下有 references/ 和 examples/。
```

**② 使用提示词**　在同一目录新开一个助手会话，粘贴下面这段。已有明确需求时，把第二行换成你的需求。

```text
使用当前项目的 cerumusic-plugin-dev 技能，带我从零做一个澜音 v3 插件。
先问我想做什么插件、用户会在澜音哪里操作，以及我希望看到什么结果。等我回答后再选模板。
跟我确定一个能在桌面验证的例子，然后实现、测试、构建并校验，给我生成的 JS 路径和试用步骤。
如果我需要上线，再按我选的渠道发布，并验证用户实际下载到的文件。
```

如果想跟做一个现成的播放规则插件，可从下面的工程命令开始。[在线安装与使用教程](https://ceru.docs.shiqianjiang.cn/guide/plugins/v3/ai-development.html#skill-prompts)

开发手机遥控器时，先声明并获准 `network.serve` 和 `network.serve.lan`。在集成 Core 3.0.2 或以上的桌面宿主启动局域网监听后，从服务句柄的 `lanUrls` 读取手机访问地址和实际端口。旧宿主使用 `handle.lanUrls ?? []` 判断，并提供手动输入地址的入口。[服务与音频流](./docs/SERVER-AND-STREAMS.md)

## 用 AI 开发澜音插件

本仓库维护 `cerumusic-plugin-dev`。它指导 AI 选择模板、编写清单和插件逻辑、检查权限、构建并验证成品，涵盖音源、账号、歌单导入、页面、皮肤、播放规则和 v2 迁移。[技能源码与配套参考](./packages/cli/skills/cerumusic-plugin-dev/SKILL.md)

**1. 创建工程并安装技能。** 准备 Node.js 22.12 或以上和 npm。下面用播放规则举例。已有插件可进入自己的工程，直接执行最后一行。

```sh
npx --yes create-ceru-plugin@3.0.2 my-play-rule --template playback-hook --lang ts
cd my-play-rule
npm install
npx skills add CeruMusic/CeruMusic-Plugin-Cli --skill cerumusic-plugin-dev --agent codex
```

使用 Claude Code 时，把 `--agent codex` 换成 `--agent claude-code`。加 `--global` 可在多个工程中使用。手动安装到 Codex 时，将本仓库完整的 `packages/cli/skills/cerumusic-plugin-dev/` 复制到工程的 `.agents/skills/` 下，包括 `references/`、`examples/` 和 `agents/`。

**助手和语言。** 在 Codex 的对话中可以输入 `$cerumusic-plugin-dev`，在 Claude Code 中可以输入 `/cerumusic-plugin-dev`。对于能读取项目文件的其他助手，可以直接请它读取技能目录的 `SKILL.md`，再按任务打开相对链接中的参考文件。提示词可用中文或英文，例如 “Use cerumusic-plugin-dev to build a playlist importer. Ask me what the input looks like, then help me test and release it.” 插件本身支持 JS 与 TS，已有项目沿用原语言。

**2. 在插件工程里给助手一个可验证的需求。** 用 Codex 打开 `my-play-rule`，在新会话中发送下面的提示词。

```text
使用 $cerumusic-plugin-dev 修改当前播放规则插件。用户把标题以「[优先]」开头的歌曲加入队列时，
将它安排为下一首。普通标题和未授权时沿用原入队位置。
请同步修改 tests/hooks.json，覆盖这三种情况，实际运行测试并给出生成的 JS 路径。
```

只有初步想法时，也可以说「我想做一个澜音插件，请先帮我理清需求」。助手会从用户入口和验收用例开始，再选择模板。如果目标包括上线，说明发布到自己的下载页、GitHub Release，还是社区订阅。技能会指导助手核对最终文件、下载地址和 SHA-256，并用下载件复验。[需求示例](./packages/cli/skills/cerumusic-plugin-dev/references/intake.md) · [上线与回读验证](./packages/cli/skills/cerumusic-plugin-dev/references/release.md)

**从一份能运行的示例开始。** 让助手选一个和需求最接近的例子，在空工程里复现输入和预期结果，再替换成自己的数据。HTTP 示例附带只监听本机的 Node 服务。WASM 示例附带可读的 WAT 源码和编译好的模块，从侧栏按钮即可核对计算结果。[文本导入与去重](./packages/cli/skills/cerumusic-plugin-dev/references/import.md#fixture) · [本地 HTTP 请求与分页](./packages/cli/skills/cerumusic-plugin-dev/references/network.md#fixture) · [侧栏按钮与视图状态](./packages/cli/skills/cerumusic-plugin-dev/references/views.md#fixture) · [嵌入 WASM](./packages/cli/skills/cerumusic-plugin-dev/references/wasm.md)

**3. 测试并构建。** 在这个工程运行以下命令。`npm test` 执行模板的离线 Hook 场景，`validate` 检查上一步生成的 `dist/plugin.js`。

```sh
npm test
npm run check:compat
npm run typecheck
npm run build
npm run validate
```

在支持 v3 的澜音里做最后一次验证。运行 `npm run dev`，等待 `CERU_BUILD_READY`，在 **设置 → 插件管理 → 管理设置 → 本地开发** 开启 **插件开发者模式**，点击 **添加本地 JS 文件**。选择终端给出的成品路径，分别用带前缀和普通标题的歌曲执行“加入队列”，核对授权和撤权后的顺序。[音源入门实战](https://ceru.docs.shiqianjiang.cn/guide/plugins/v3/ai-development.html) · [模板目录](https://github.com/CeruMusic/CeruMusic-Plugin-Template#模板目录)

## 工具链与版本

新工程提供 `npm run check:compat`，可在构建前检查目标宿主的 API、组件库版本与播放器区域契约。检查范围与 `--host` 用法见[兼容性检查](docs/COMPATIBILITY.md)。

上面的教程使用 `create-ceru-plugin@3.0.2` 和支持 v3 的澜音 2.6.1 桌面。面向旧版宿主的作者可用 `npx create-ceru-plugin@0.3.16` 或 `@legacy-v2`。早期的离线作者套件见 [v3.0.0 Release](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/releases/tag/v3.0.0)。

要做播放规则，选择 `--template playback-hook --lang ts`（也支持 js），安装后运行 `npm test`。可编辑 `tests/hooks.json` 新增场景。每个场景会在新 worker 中用真实 v3 契约执行，失败会报告场景名；不连接实际播放器。`npm run dev` 用于在桌面开发模式中复验。 详见[播放与队列拦截指南](docs/OPERATIONS.md)。

澜音插件开发工具链：TypeScript、Vue、React、单文件构建、桌面开发者模式和动态发放。

这是 v3 协议的本地开发工具链。旧插件仍由冻结的 v2 环境运行，v3 的安装包容器版本仍为 2。

源码联调运行 `npm ci`、`npm run build`、`npm run pack:all`。历史本地验收见 `docs/v3-local-qa.md`。

v2 项目可使用冻结的 CLI `0.3.16`，或按 [v3 清单与迁移指南](docs/MANIFEST-V3.md) 在副本中执行 `ceru-plugin migrate`。

以下为历史版本记录。

0.3.5 新增 `playlistSections` 和 `sectionId` 导航，将插件个人歌单直接放入 Host 现有本地／云歌单页。`connected-library` 模板和独立工作台包含对应示例。

0.3.15 同步内嵌模板快照：脚手架生成的项目把 SDK/CLI 依赖指向 `^0.3.15`（0.3.14 发版时漏掉这一步）。模板内容与 [CeruMusic-Plugin-Template](https://github.com/CeruMusic/CeruMusic-Plugin-Template) 保持一致。

0.3.14 曲目新增可选的高清封面协议 `tracks.artworkHires`，插件可在保留低清 `artwork` 的同时声明更大尺寸封面。

0.3.13 `ctx.library.playlists` 补齐删除能力：`removeTracks({ target, items, permissionKey, operation })` 返回 `{ removed, notFound }`，`clearPlaylist({ target, permissionKey, operation })` 清空歌单但保留歌单本体。两者都要求 `library.delete`，宿主侧通过 `createHostLibraryBridge` 的 `remove` / `clear` 接入现有歌单服务，并在持久化成功后发送 `library.changed`。

0.3.12 插件网络请求支持宿主注入代理：`requestNetwork` 新增 `setNetworkProxyResolver`，宿主可让搜索、歌词等请求遵循应用自身的网络代理设置。

0.3.11 用户 Ctrl+C/Esc 取消时正常退出（不再返回 130 让 `npm create` 报错）。

0.3.10 修复交互向导结束后进程不退出：会话结束会停掉挂起的 stdin 读取，让 CLI 正常返回。

0.3.9 修复 Windows 下方向键选择失灵：连续提问不再反复切换终端原始模式，避免下一次输入被控制台行编辑缓冲吞掉。

0.3.8 的交互脚手架改用方向键选择模板与语言，选项自带一行说明，目录非空会就地提示重填，创建后打印后续步骤卡片。非交互终端仍输出原来的纯文本结果，脚本调用不变。

也可以从源码运行：npm ci、npm run build，再使用 node packages/create/dist/bin.js 创建工程。

## 快速开始

需要 Node.js 22.12+。

```bash
node packages/cli/dist/bin.js init my-plugin --template vue --lang ts
cd my-plugin
npm install
npm run dev
```

在澜音「设置 → 插件管理 → 管理设置 → 插件开发者模式」添加终端打印的本地 JS 路径。保存后重新构建，在真实宿主预览；编译失败不会覆盖上一个可用产物。

```bash
npm run build
npm run validate
```

最终只交付 `dist/plugin.js`。`.jsx/.tsx/.vue` 只是开发源码，安装时不再编译。

CLI 是可选工具，不是插件运行标准。无需 npm 的手写插件见 [examples/handwritten/plugin.js](examples/handwritten/plugin.js)：

```javascript
exports.manifest = {
  manifestVersion: 3,
  id: 'example.hello',
  name: '问候插件',
  version: '1.0.0',
  engines: { hostApi: '^3.0.0', logicRuntime: 'ceru-js@1' },
  entry: { logic: { module: 'logic.main' } },
}

exports.activate = async function (core) {
  const ui = require('@ceru/ui')
  core.log.info('插件已启动', { hasUi: Boolean(ui) })
}
```

安装器静态读取 `exports.manifest`，不会执行插件来获取名称或权限。`exports.activate` 是不可见逻辑，`exports.surfaces` 是可见界面，两者可以同时存在。

## 模板

| 模板              | 内容                                         |
| ----------------- | -------------------------------------------- |
| source            | 本地搜索 demo、标准 Provider、结构化解析结果 |
| connected-library | 连接表单与状态更新 demo                      |
| account-qrcode    | 扫码登录默认模板、宿主组件或纯 HTML/CSS 自定义内容 |
| page-extension    | 复用宿主 Vue、TDesign 和音乐列表，接入页面与歌单动作槽 |
| player-skin       | 复用桌面歌词、封面与背景，扩展播放器区域     |
| encrypted-source  | 内置解密、WASM 变换和本机服务三个可运行音源 |
| playback-hook     | 播放与队列拦截，附带可离线执行的测试场景     |
| importer          | 曲目去重与导入计划预览                       |
| guest-adapter     | 父插件与 Guest bootstrap 的边界              |
| web-surface       | 普通 DOM 页面                                |
| vue               | Vue 单文件组件、scoped CSS                   |
| vue-tsx           | Vue TSX 组件                                 |
| react             | React TSX/JSX、Hooks                         |
| web-dist          | 封装已构建的本地 index.html、脚本和样式      |

每种模板提供 TS 与 JS 变体。使用本地开发包的 `npm run templates` 查看清单，`npm run create -- ../my-plugin` 交互选择模板与语言。

模板源码与社区成品插件在独立仓库维护：[CeruMusic-Plugin-Template](https://github.com/CeruMusic/CeruMusic-Plugin-Template)。CLI 内包含有摘要记录的模板快照，创建项目不临时执行远端模板脚本。

## Vue / React 如何进入一个文件

.vue、TSX/JSX 在开发机编译为 JavaScript。CSS、声明式界面与静态资源一起封装；安装时在独立 Surface 中挂载，不把第三方组件插入可信的主界面组件树。

清单的 `entry.views[].kind` 决定组件从哪里来。`component` 视图由宿主向隔离视图注入 Vue、TDesign 和 SDK；从 `useHostComponents()` 取得音乐组件，发行文件只携带作者的视图代码、样式、资源及作者引入的其他依赖。要跟随桌面外观，请使用 [组件视图指南](docs/COMPONENT-VIEWS.md)，不要复制桌面源码。`web` 视图则自带它使用的 Vue/React 等运行库；`native` 视图只返回宿主认识的描述，由桌面绘制，不需要作者打包前端框架。

发行文件不会把 node_modules、TypeScript 编译器、Vue SFC 编译器、开发服务器或 npm 工程交给插件用户。

## require 与依赖

手写文件可直接 `require('@ceru/http')`、`require('@ceru/ui')`、`require('@ceru/socket')`、`require('@ceru/library')`、`require('@ceru/account')`、`require('@ceru/player')`、`require('@ceru/tools')`、`require('@ceru/crypto')`、`require('@ceru/compression')`、`require('@ceru/encoding')` 或 `require('lodash')`。这些模块由 Host 提供，不增加插件包体。

CLI 项目中的其他 npm 包、本地模块、ESM import 和字面量 CommonJS require 均由 esbuild 打入最终文件。动态 require、未知 `@ceru/*` 模块、残留 import 和无法在浏览器运行的 Node 原生模块会在构建时失败。离开 CLI 时可以使用任意 bundler；Core 不读取 `node_modules`。

## Provider 与首页

Provider 按业务域组织，减少含糊的通用方法：

```typescript
core.providers.register('tx', {
  tracks: { search, resolve, lyrics },
  playlists: { search, categories, list, get },
  charts: { list, getTracks },
  sharing: { describe },
})
```

首页页签由 `ui.homeSections` 提供。没有启用插件贡献 `playlists` 或 `charts` 时，正式 Host 不显示对应首页页签；安装音源插件后复用软件现有歌单和排行榜界面。`ui.slots` 可以在稳定 Slot 中追加、前置、包裹或替换隔离 Surface。CSS 通过 `ui.styles` 贡献，Surface/Slot CSS 自动限定作用域；全局 CSS 需要 `ui.styles.global` 权限。插件 JavaScript始终留在沙箱中，不直接获得 Electron renderer DOM。

标准歌曲、歌词、歌单、排行榜、分享和权限说明见 [宿主服务与数据契约](docs/HOST-SERVICES.md)。
播放器皮肤模板、逐字歌词组件和全屏调试条见 [播放器区域与皮肤](docs/REGIONS-AND-SKINS.md)。

运行 `npm run build` 后，可用 `ceru-plugin preview dist/plugin.js` 校验产物并打印桌面添加路径。命令不启动服务器或窗口；最终界面、授权和播放以真实桌面为准。

已有网页产物可使用 web-dist 模板。当前支持本地静态 HTML、模块脚本、CSS 和普通图片/字体；远端脚本、HTML 内联事件、srcset 与依赖独立运行服务器的页面不属于该模式。

## 编辑器与共享能力

- VS Code 自带启动/附加调试配置、后台任务、JSON Schema 关联和代码片段。
- 按 F5 选择 Watch Ceru plugin。已经在终端运行 npm run dev 则无需再启动。
- 如果 VS Code 打开的是父目录或多个仓库，打开生成的 ceru-plugin.code-workspace 才能直接看到该子工程的配置；F5 始终执行“运行和调试”下拉框当前选中的配置。
- 监听器输出 `CERU_BUILD_READY <产物路径>`。在澜音的开发者面板可以查看运行环境、重载错误和移除预览。
- Vue 模板推荐 Vue - Official 扩展；所有模板提供 Prettier 配置。
- SDK 提供参数、返回值、资源引用、错误码、权限名和图标名提示。

```typescript
import { definePlugin, hostIcon } from '@shiqianjiang/ceru-plugin-sdk'

const qqIcon = hostIcon('platform.tx')

export default definePlugin((ctx) => {
  ctx.actions.register('hello', async () => {
    const names = ctx.utils.lodash.uniq(['Morning', 'Night', 'Morning'])
    const icon = await ctx.icons.url('platform.tx')
    const cover = await ctx.assets.url('placeholder.cover')
    ctx.log.info('Shared utilities ready', { count: names.length })
  })
})
```

提供 25 个图标名称、3 个静态资源名称与 64 个类型化 Lodash 方法。图标包括 QQ、酷狗、酷我、网易云、咪咕及通用图标。声明里使用宿主资源引用，不会将这些图片或 Lodash 打进每一个插件。

## 命令

```text
ceru-plugin init <directory> --template source --lang ts
ceru-plugin list-templates
ceru-plugin build
ceru-plugin dev
ceru-plugin dev --project path/to/my-plugin
ceru-plugin preview dist/plugin.js
ceru-plugin validate dist/plugin.js --json
ceru-plugin keygen --out .keys/publisher
ceru-plugin sign dist/plugin.js --key .keys/publisher.private.pem
```

dev 只监听本地工程，不启动窗口或 HTTP 服务。preview 只校验文件并打印添加指引。`network.request` 授权任意公网 HTTP(S)，`network.socket` 授权公网实时连接；局域网和 localhost 另需 `network.private`，不维护域名白名单。

开发 Host 提供真实模块执行、隔离页面、HTTP 代理和有限媒体预览。生产安装授权、系统凭据保险箱、完整音乐业务、Guest 安装与分享服务不由此工作台代替。未实现的能力会明确报错。

## 动态发放

核心编译一次，为不同用户生成小型个性化数据和发放签名。

```bash
ceru-plugin keygen --out .keys/publisher
ceru-plugin keygen --out .keys/issuer
ceru-plugin template dist/plugin.js --key .keys/publisher.private.pem --issuer-key .keys/issuer.public.pem --out dist/template.js
ceru-plugin issue dist/template.js --key .keys/issuer.private.pem --config delivery.json --out dist/customer.js
```

delivery.json 的基础示例：

```json
{
  "display": { "name": "我的音源" },
  "activation": { "mode": "one-time-code", "code": "YOUR_REDEMPTION_CODE" }
}
```

默认个性化规则不允许任意配置键；额外字段需要在生成模板时通过 --policy 声明。权限、模块入口与核心代码不能通过个性化数据改写。

高并发服务直接使用发行库，而不是每次启动 CLI：

```typescript
import { readFile } from 'node:fs/promises'
import { PreparedIssuer } from '@shiqianjiang/ceru-plugin-issuer'

const issuer = new PreparedIssuer(await readFile('template.js'), {
  issuerPrivateKey: await readFile('issuer.private.pem', 'utf8'),
  trustedPublicKeys: [await readFile('publisher.public.pem', 'utf8')],
})

// 在业务接口中先验证订单/账号，再调用：
const file = issuer.issue(
  { display: { name: '用户的音源' } },
  { deliveryId: 'your-idempotency-id' },
)
```

writeTo(writable, data) 可流式写入固定主体，调用者负责结束流及 HTTP 鉴权/缓存策略。长期 Key 放入任何 JS 文件都可被复制；优先交付一次性激活信息，由服务端验证权益。

## 包

| npm 包                           | 用途                         |
| -------------------------------- | ---------------------------- |
| create-ceru-plugin               | 交互脚手架                   |
| @shiqianjiang/ceru-plugin-cli    | 构建、调试、校验与签名命令   |
| @shiqianjiang/ceru-plugin-sdk    | 插件作者的类型与小型辅助函数 |
| @shiqianjiang/ceru-plugin-issuer | 静态校验、签名、缓存模板发放 |

## 开发本工具链

```bash
npm ci
npm test
node scripts/sync-templates.mjs ../CeruMusic-Plugin-Template/templates
npm run pack:all
```

真实桌面集成检查（需同版本桌面源码、已构建的 Windows app.asar，以及桌面项目本地 Electron 依赖）：

```bash
node test/electron-smoke.mjs /path/to/CeruMusic /path/to/win-unpacked/resources/app.asar
```

使用临时资料验证桌面插件启停、侧栏、搜索播放、入队、热重载和运行隔离，不安装到个人资料。

## 安全与许可

静态验证不是恶意代码沙箱。签名有效只说明内容对应某个密钥；没有可信公钥时，验证结果为 verified-untrusted。生产 Host 必须独立执行权限与资源边界。

工具源码为 MIT。调试预览中复用的 CeruMusic 图标/图片保留 AGPL-3.0-only 与原始署名，见 CLI 的 ASSET_LICENSE 和 NOTICE；第三方运行时保留各自许可证。模板引用宿主资源，不自动把这些预览资产复制到插件发行文件。

设计背景见 [设计文档](docs/design.md)，具体已实现接口以当前包和测试为准。
