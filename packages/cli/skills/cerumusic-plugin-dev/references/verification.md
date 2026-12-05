# Verification · 桌面验收与排错

## 从成品到桌面

| 步骤 | 可以据此判断什么 |
| --- | --- |
| `npm run check:compat` | 默认比较 CLI 内置的参考运行时。拿到目标桌面的兼容配置后，用 `npm run check:compat -- --host ../ceru-host.json --json` 指向实际文件 |
| `npm run typecheck` | 核对生成的配置类型和 TS/Vue 签名。这一步不产生新 JS |
| `npm run build` 后运行 `npm run validate` | 成功生成指定输出文件，校验能识别插件 ID、版本、模块和 `manifestVersion: 3`。自定义了文件名的项目，核对校验脚本使用的是同一路径 |
| `npm run dev` | 在本地监听源码，每次出现 `CERU_BUILD_READY` 后桌面可加载新文件。`npm run preview` 只校验并打印添加指引 |
| 普通安装 | 移除开发预览后，在测试桌面的「设置 → 插件管理」添加本次生成的 JS 并启用，再从实际入口重复核心操作。同 ID 的开发预览会暂停已安装的实例 |

记录插件版本、实际产物、测试输入、预期与观察结果。对改动选择相应的验收场景。

- **音源**可用一首已知歌曲、一个无匹配关键词和最后一页验证。要求播放时，点播已知测试资源，核对实际音频和音质。歌词用行切换和拖动进度验证。
- **页面或皮肤**应能关闭再打开，保存修改后能热重载。皮肤另测换曲和恢复默认。持久设置另测同 ID 插件在重启后的值。
- **权限与账号**可对同一动作测授权、拒绝和撤销。取消登录后原连接应可用，切换连接后数据应属于所选账号。
- **导入**要检查顺序、重复和取消。**Hook** 要覆盖命中、不命中和未授权。使用离线样例时注明环境。

## 从现象反查

| 现象 | 先检查 | 复测方式 |
| --- | --- | --- |
| 类型检查通过，桌面还是旧效果 | 构建是否成功。`validate` 读到的 ID 和版本、预览行「完整路径」是否与本次一致 | 修改一句能看见的文案或一个演示歌名，等待新的 `CERU_BUILD_READY` 后重试 |
| 能加载，没有入口 | Provider/页面/导入器是否声明并按 ID 注册。页面的 mount、view、when 是否匹配。严格模式下槽位会隐藏 | 从该功能对应的宿主入口打开，用满足显隐条件的账号或来源测试 |
| 能搜索，点击失败 | 区分页面消费已有音源与插件自己提供解析。检查所选 Provider、原曲 `ref`、请求音质、授权与 `resolve` 的结构化结果 | 在同一来源用已知可播与不可播各一首复测，检查真实音频 |
| 组件构建拒绝某个依赖 | 看构建报错指向的视图入口和依赖。宿主组件使用受支持的 SDK、Vue、TDesign 接口。普通独立前端可使用 Web 视图 | 选择匹配的视图种类，重新编译并在目标桌面打开 |
| 凭据或网络权限报错 | 对照清单 `key` 与调用的 `permissionKey`，检查私网授权、账号绑定的 origin 和实际连接 ID | 从用户入口授权，再测撤权和另一账号。日志中保留状态和方法，删去令牌、Cookie、签名 URL |

**Report the tested layer.** Record the CLI and target desktop version, fresh artifact path, input and observed output. For JS templates with `checkJs: false`, a passing typecheck does not prove every callback's shape. For either language, exercise a real operation or a bounded fixture. If the behavior needs a logged-in account or desktop UI and only an offline scenario was available, identify that exact untested step.

**Source check.** [CLI commands](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/cli/src/index.ts) · [Compatibility target selection](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/cli/src/compatibility.ts) · [Desktop development files](https://github.com/timeshiftsauce/CeruMusic/blob/v2.6.1/src/main/services/plugin/devMode.ts)
