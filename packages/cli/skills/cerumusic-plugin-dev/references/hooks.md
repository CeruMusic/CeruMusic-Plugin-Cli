# Operation hooks · 播放规则与事件

**Direction.** A Provider's `tracks.resolve` provides media for a track. A `player.resolve` Hook wraps an existing desktop operation. A `:done` event observes an outcome. Select the interface corresponding to what the user wants to change or observe.

要改变一次操作，用 `ctx.hooks.on`。只想知道最终结果，可订阅对应的完成事件，例如 `player.play:done`。先核对该操作的拦截权限、是否允许取消、参数和时限。播放与队列拦截模板使用 `player.intercept`。只观察播放结果时，按事件所需能力声明权限。[操作契约表](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/docs/OPERATIONS.md)

例如在 `playback-hook` 的 `definePlugin` 回调内替换已有的 `queue.add` 处理器。把标题以「[优先]」开头的歌曲放到下一首，其余沿用宿主行为。

```ts
ctx.hooks.on('queue.add', async (op, next) => {
  if (op.input.tracks.some(track => track.title.startsWith('[优先]'))) {
    await next({ ...op.input, position: 'next' })
  }
})
```

从模板的 `tests/hooks.json` 复制一个 `queue.add` 场景，修改标题和期望位置与新规则一致。保留一个同输入但 `granted: false` 的场景，再测普通标题。运行 `npm test`，检查下游收到的位置与执行次数。修改示例前缀后同步更新测试中原前缀的预期。

需要改写时让 `next(newInput)` 执行下游，可取消的操作可调用 `op.preventDefault()`。同一回调里再次主动发起被拦截的操作会导致重复处理。桌面联调时从用户实际的点播或入队入口触发，核对管理设置中的授权、暂停状态和操作记录。离线测试验证回调逻辑，桌面复验覆盖用户入口。[Hook 调试指南](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/docs/HOOKS-AND-EVENTS.md)

Use `next()` for explicit delegation, `next(newInput)` to change the downstream input and `op.preventDefault()` only for a cancelable operation. When a handler returns without intervening, the bus can continue down the chain. Once delegated, the downstream action normally runs once. The special `player.resolve` retry allows one different input after a failed downstream status. This exception does not apply to queue insertion. Consult the catalog for each operation's cancelability and timeout.

- **Pre-commit interception (`ctx.hooks.on`) vs. post-commit observation (`ctx.events.on`)**:
  - Only register `ctx.hooks.on('track.like', ...)` (`library.intercept`, 800 ms budget) when the plugin genuinely intends to **cancel** (`op.preventDefault()`) or **rewrite** `{ track, liked }` before local commit. Returning `undefined` without calling `next()` passes through unchanged without marking the plugin in `handledBy`.
  - For mirroring local likes to an external platform account, prefer `provides.accounts[].capabilities: ['likes']` (`likes.set`) or post-commit `ctx.events.on('track.like:done', ...)` / `ctx.events.on('favorites.changed', ...)` (`library.read`), guarding against self-originated writes (`event.source.kind === 'plugin' && event.source.pluginId === ctx.plugin.id`).
  - **Private track handle projection**: Account-scoped (`connectionId`) tracks cross the hook and operation-event bus as temporary `{ kind: 'track', providerId: 'private', id: '<handle>' }` references for third-party plugins so private IDs never leak across plugins; Core unmasks `{ kind: 'track', providerId, id }` **only** for the track's owning plugin and automatically restores the private handle if the owner returns without substituting another track.

For template scenario files, a prevented default expects `prevented: true` with no expected default input. An allowed default expects `prevented: false` and its expected input. The CLI starts a new worker per scenario. To test desktop integration, grant/revoke the matching capability and trigger the same user operation with marked and ordinary tracks.

**Source check.** [SDK hook types](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/sdk/src/hooks.ts) · [Operation catalog](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/core/src/operation-catalog.ts) · [OperationBus](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/core/src/operation-bus.ts) · [Offline harness](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/cli/src/test-hooks.ts) · [Desktop Hook wiring](https://github.com/timeshiftsauce/CeruMusic/blob/v2.6.1/src/main/services/plugin/v3/V3PluginHost.ts)
