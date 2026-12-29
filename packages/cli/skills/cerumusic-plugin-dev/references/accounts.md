# Accounts · 登录与个人曲库

**Direction.** Desktop → registered account implementation. `accountId` identifies the manifest declaration. `AccountConnection.id` identifies a specific login. A platform profile's own `id` identifies that platform user. Use the connection ID to scope private collections.

在 `provides.accounts` 声明账号 ID、`loginMethods` 和实际提供的 `capabilities`，在 `ctx.accounts.register(id, implementation)` 注册同一 ID。想做个人歌单时先跑通 `connected-library` 的本地表单。需要二维码时看 `account-qrcode` 的 `login` 和 `poll`。

- 用 `ctx.accounts.current(id)` 读取当前连接和过期状态。集合回调按 `account.id` 区分连接，Provider 按 `operation.connectionId` 取本次操作的连接。账号切换后，确保正在返回的收藏或歌单仍属于发起请求的账号。
- **曲目引用作用域（`scope: 'provider'` vs `connectionId`）**：个人歌单容器本身和账号专属私有资源（如私人云盘上传曲目）不写 `scope` 并携带 `pluginId` + `connectionId`；但个人歌单或推荐流中包含的**同平台标准公开歌曲**应保持 `{ providerId, kind: 'track', id, scope: 'provider' }`，**严禁在 `scope: 'provider'` 的曲目上再追加 `connectionId`**（`assertResourceRef` 会拒绝混合引用，且混合挂上 `connectionId` 会使公开歌曲退化为私有连接曲目，影响跨插件解析与红心去重）。
- **「我的喜欢」与第三方平台双向红心同步规范**：
  1. **首选宿主托管通道**：在 `provides.accounts[].capabilities` 声明 `"likes"`，并在 `ctx.accounts.register(id, { likes: { list, set } })` 实现 `likes.set(account, { ref, liked }, operation)`。当用户为该激活连接开启红心同步后，无论是公开 `scope: 'provider'` 的同平台歌曲还是当前连接下的曲目，宿主在本地落库后都会自动调用 `likes.set`，不受 800 ms 拦截器预算限制，平台失败也不回滚本地收藏。
  2. **自定义事后同步**：若需自定义同步队列（如批量拉取写入 `ctx.favorites.add` + 监听本地变更），请订阅**落库后完成事件** `ctx.events.on('track.like:done', ev => ...)` 或 `ctx.events.on('favorites.changed', ev => ...)`（仅需 `library.read`），检查 `!ev.prevented && !ev.failed` 并跳过本插件自身发起的写入（`ev.source.kind === 'plugin' && ev.source.pluginId === ctx.plugin.id`），**不要滥用落库前拦截器 `ctx.hooks.on('track.like')` 做远端网络同步**。
- `auth.qrcode` 可接收二维码图片或登录 URL。轮询区分 `waiting`、`scanned`、`expired` 和 `done`，平台确认成功后才完成登录。取消时结束本次会话。网页登录与 OAuth 的字段按当前 SDK 的 `auth.browser`、`auth.oauth` 签名填写。
- 带凭据的业务请求给 `ctx.http.request` 传 `credential: account.credential` 和 `operation`。绑定的 HTTPS origin 与 `credentials.use` 的授权范围要吻合。凭据由宿主管理，只向页面传展示数据。服务明确返回登录失效时再按本次请求的连接和凭据句柄上报。
- 用两个测试账号依次登录、切换、退出。取消登录后应保持原状态。切换后收藏、历史和歌单应随账号改变。仅有演示账号时标记实际平台登录尚待验证。[账号 API 与权限](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/docs/ACCOUNTS.md)

| Login method | Value passed back to the host |
| --- | --- |
| `form` | `auth.form` yields submitted fields or `null`. Verify the upstream response, then return the credential and its binding for credentialed network use. |
| `qrcode` | Supply either `image` or `url`, `expiresInMs` and a poll callback. `done` carries the login result. Use the operation supplied to that poll. |
| `oauth` / `browser` | Return the `AccountLoginReceipt` from the matching auth method unchanged, or `null` on cancellation. The desktop checks the session's `completionId`. |

Collection readers receive `(account, request, operation)`. Use `request.limit` and `request.cursor`. The public QR view exposes waiting/scanned state and expiration time. Keep completion and credential handling in Logic. A network timeout alone does not establish that a credential expired. When upstream explicitly reports expiration, report the connection and credential from the same failed operation. The desktop verifies both against the currently selected account.

<a id="fixture"></a>

## SDK fragment · 扫码状态与取消

Inside the existing `login({ auth })` method in the `account-qrcode` template, this JS/TS fragment exercises waiting, scanned and expired with synthetic data. Keep the template's account declaration, registration and `profile` implementation. The reserved URL represents a QR payload and serves no login page.

```js
let polls = 0
return auth.qrcode({
  url: 'https://login.example.invalid/demo',
  expiresInMs: 60000,
  async poll(operation) {
    operation.signal.throwIfAborted()
    polls += 1
    if (polls >= 3) return { status: 'expired' }
    return { status: polls === 1 ? 'waiting' : 'scanned' }
  },
})
```

**Pseudocode · 虚构上游协议。** The words in uppercase describe service-specific work. Implement them against the real, authorized service's documentation. Map its response to the SDK only after verification. Keep each ticket local to the login that created it.

```text
START_SESSION → { ticket, qrUrl, ttlSeconds }              # invented response
pass qrUrl and ttlSeconds × 1000 to auth.qrcode
on each poll(operation), READ_SESSION(ticket, operation)
  "awaiting_user"  → return { status: "waiting" }
  "seen"           → return { status: "scanned" }
  "timed_out"      → return { status: "expired" }
  "approved"       → verify the response, then return
                     { status: "done", credential: verifiedToken,
                       binding: { origin: verifiedHttpsOrigin, sendAs: "bearer" } }
  unexpected state → report a sanitized error for this attempt
```

The final branch assumes a service that documents bearer authentication. Derive the binding origin from the documented HTTPS resource API. The QR URL belongs to the user-facing login step and can have a different origin. Test cancellation and expiration separately from a successful login. A redacted sample can preserve status values and TTL units while replacing the ticket, QR link and token with invented values.

**Source check.** [AccountLoginRequest and AccountImplementation](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/sdk/src/accounts.ts) · [Desktop session, origin binding and expiration](https://github.com/timeshiftsauce/CeruMusic/blob/v2.6.1/src/main/services/plugin/accounts/controller.ts) · [QR template](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/cli/templates/account-qrcode/ts/src/index.ts)
