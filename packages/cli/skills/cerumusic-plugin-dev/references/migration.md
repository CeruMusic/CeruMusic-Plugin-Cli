# Migration and lifecycle · v2 迁移与数据升级

**Choose the target first.** A fix to an existing v2 release can use its existing toolchain. A v3 port needs a project copy or branch, matching v3 dependencies, a migrated manifest and runtime verification of the logic.

需要兼容澜音 2.0–2.4 系列时，保留 v2 产物和它的更新渠道。维护 v2 可使用 `create-ceru-plugin@0.3.16`。支持 v3 的双运行时桌面可继续加载对应的 v2 成品。先确认用户要修旧版还是交付新的 v3 版本。

迁移时从已有 v3 工程调用本地 CLI，目标放在旧工程的副本或独立分支。示例中 `../my-v2-copy` 是该副本。

```sh
npx --no-install ceru-plugin migrate --project ../my-v2-copy
```

迁移命令处理清单。检查 `modules.logic/share/surfaces → entry.logic/share/views`、`contributes → provides/ui`、`permissions → uses.permissions`。手动升级副本的 CLI/SDK 与锁文件，将旧的顶层 Provider 方法改为 `tracks.search` 等分组方法。遇到旧 `schema` 视图或账号菜单时，按功能重建 v3 视图或账号声明。单文件校验可能显示 `sourceFormat: "exports-v2"`，插件协议以 `manifestVersion` 为准。

原位升级测试用相同的插件 ID、新版本号和备份过的测试数据。先在旧版保存一项设置，再装新版本验证读取和迁移。扩大权限范围后复查授权。向使用者交付构建的单文件和安装说明。要投稿到社区目录时，再按对应版本准备索引资料。[迁移指南](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/docs/MANIFEST-V3.md) · [社区投稿约定](https://github.com/CeruMusic/CeruMusic-Plugin-Template/blob/main/CONTRIBUTING.md)

For persisted state, match the lifecycle to the event. In the options form of `definePlugin`, a lifecycle-only worker registers the requested `onInstall`, `onUpdate` or `onUninstall` callback without running normal `setup`. A same-ID upgrade can read old storage in its update callback. The desktop's lifecycle-only worker exposes a limited service set, including its own storage and config, with no interactive permission prompt. Make migrations safe to repeat and check them using old test data and a normal install/update. Development hot reload alone does not establish that the upgrade path ran.

**Source check.** [CLI migrateProject](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/cli/src/migrate.ts) · [SDK definePlugin](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/sdk/src/index.ts) · [Desktop lifecycle-only worker](https://github.com/timeshiftsauce/CeruMusic/blob/v2.6.1/src/main/services/plugin/v3/lifecycleOnly.ts)

**Running instance.** Use `ctx.lifecycle.onConfigChange(keys => …)` or `onPermissionChange` to refresh capability-dependent state. Register cleanup with `ctx.effects.add(dispose)` for listeners and resources created by this instance. `onUpdate(ctx, { from })` in the options form can decide which older data needs migration. For an idle task the SDK threshold is milliseconds, at least 60,000 in the reference runtime. Test one notification per enable/disable cycle and separately test ordinary installation/update. [Lifecycle events and signatures](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/sdk/src/lifecycle.ts) · [Desktop delivery of lifecycle events](https://ceru.docs.shiqianjiang.cn/guide/plugins/v3/lifecycle.html)
