# AI Agent tools and skills · 向宿主 AI Agent 提供具名工具与专属技能

v3 plugins (`@shiqianjiang/ceru-plugin-sdk` / `@shiqianjiang/ceru-plugin-core` 3.2.0+) can expose **named, typed AI tools** (`manifest.provides.aiTools` + `ctx.aiTools.register`) and **domain skills** (`manifest.provides.aiSkills`) to CeruMusic's built-in AI Agent ("小酱").

`PluginCore` is the production execution boundary: it validates tool `inputSchema`s before plugin code runs, strips/rejects prototype-pollution keys (`__proto__`, `prototype`, `constructor`), enforces `OperationContext` deadlines and `AbortSignal` cancellation, caps input/output byte sizes (`128 KiB` / `512 KiB`), and cleans up registrations on `dispose()`.

## Choose the contract · 选择工具与技能声明方式

| Goal / 目标 | Manifest path | Logic / Resource |
| --- | --- | --- |
| Expose a dedicated named AI tool with typed parameters / 暴露带强类型参数的具名 AI 工具 | `manifest.provides.aiTools[]` | `ctx.aiTools.register(toolId, async (input, operation) => ...)` |
| Reuse an existing `provides.actions` handler as a named AI tool / 将已有 Action 映射为具名 AI 工具 | `manifest.provides.aiTools[]` with `"action": "<actionId>"` | Existing `ctx.actions.register(actionId, ...)` (a dedicated `ctx.aiTools.register` overrides `action` if both exist) |
| Bundle a `SKILL.md` playbook teaching the Agent when and how to combine your tools / 提供多步工作流与领域规范 Skill | `manifest.provides.aiSkills[]` with `"resource": "./skills/<slug>/SKILL.md"` | Markdown file under project root (`<= 64 KiB`); CLI auto-bundles relative `.md` paths as `text` resources |
| Provide a short inline skill without a separate file / 单文件内联轻量 Skill | `manifest.provides.aiSkills[]` with `"instructions": "..."` | Inline Markdown string (`1..32768` chars); mutually exclusive with `resource` |

## Naming, schema and safety rules · 命名、Schema 与健壮性约束

1. **Explicit tool `name`**:
   - Must match `^[a-z][a-z0-9_]{1,63}$` (lowercase `snake_case`, starting with a letter, 2–64 chars) and **must not** contain double underscores `__` (reserved for Host collision namespacing).
   - Must be unique within the plugin's `provides.aiTools`.
   - Never attempt to shadow built-in CeruMusic tool names (e.g. `player_control`, `music_search`): if a plugin's `name` collides with a built-in tool or an earlier enabled plugin's tool, the Host automatically namespaces it as `<pluginSlug>__<toolName>` and updates the plugin's `aiSkills` tool references to match.
2. **Strict `inputSchema` subset (ReDoS-free & CSP-safe)**:
   - Root must have `"type": "object"`.
   - Allowed keywords: `type` (`object | array | string | number | integer | boolean`), `description`, `properties`, `required`, `additionalProperties` (boolean), `items`, `enum` (`1..64` primitives matching `type`), `default`, `minLength`, `maxLength`, `minimum`, `maximum`, `minItems`, `maxItems`.
   - Forbidden: `$ref`, `pattern` (disallowed to prevent catastrophic regex backtracking in `CORE`), `anyOf` / `oneOf` / `allOf`, and unsafe property names (`__proto__`, `prototype`, `constructor`).
   - Nesting depth `<= 8`, properties per object `<= 64`, total properties across schema `<= 128`.
   - Every key in `required` must be declared in `properties`. Optional fields with `default` are automatically hydrated by `PluginCore` before your handler runs.
3. **Risk & approval policy**:
   - `risk`: `'read'` (read-only queries), `'mutate'` (default; playback/playlist/account state updates), or `'destructive'` (irreversible deletion/reset; always forces user confirmation `'confirm'` in the chat UI).
   - `confirmation`: `'auto'` or `'confirm'` (users can still override per-tool policy in **小酱助手 → 工具权限**).
4. **Skill hygiene**:
   - Declare **either** `resource` **or** `instructions` on each `provides.aiSkills` item (never both, never empty).
   - Every item in `skill.tools` must match a declared `id` or `name` in the same plugin's `provides.aiTools` (checked at build time by `ceru-plugin-issuer`).
   - Prefer `triggers` + `alwaysActive: false` (the default) so the skill activates contextually or via `skill_activate` without consuming tokens on unrelated turns.

## Minimal runnable example · 最小可运行示例 {#fixture}

### 1. `ceru.plugin.json`

```json
{
  "manifest": {
    "manifestVersion": 3,
    "id": "example.radio-assistant",
    "name": "私人电台智能扩展",
    "version": "1.0.0",
    "engines": {
      "hostApi": "^3.2.0",
      "logicRuntime": "ceru-js@1"
    },
    "entry": {
      "logic": {
        "module": "./src/index.ts"
      }
    },
    "provides": {
      "aiTools": [
        {
          "id": "mood.recommend",
          "name": "radio_recommend_by_mood",
          "title": "按心情抽取私人电台曲目",
          "description": "根据心情标签与数量上限，从私人电台曲库返回推荐曲目清单与电台寄语。",
          "risk": "read",
          "confirmation": "auto",
          "examples": [
            "用私人电台帮我抽 3 首适合深夜专注的曲子"
          ],
          "inputSchema": {
            "type": "object",
            "properties": {
              "mood": {
                "type": "string",
                "enum": ["focus", "relax", "energetic"],
                "description": "目标情绪标签：focus(专注)、relax(松弛)、energetic(元气)"
              },
              "limit": {
                "type": "integer",
                "minimum": 1,
                "maximum": 10,
                "default": 3,
                "description": "返回曲目数量（默认 3 首）"
              }
            },
            "required": ["mood"],
            "additionalProperties": false
          }
        }
      ],
      "aiSkills": [
        {
          "id": "mood-dj",
          "name": "私人电台情绪选曲指南",
          "description": "当用户提到私人电台、按专注/松弛/元气心情抽歌时激活此选曲流程。",
          "resource": "./skills/mood-dj/SKILL.md",
          "triggers": ["私人电台", "心情抽歌", "电台选曲"],
          "examples": ["让私人电台按深夜专注心情给我抽 3 首歌"],
          "tools": ["radio_recommend_by_mood"]
        }
      ]
    }
  }
}
```

### 2. `skills/mood-dj/SKILL.md`

Optional YAML frontmatter is stripped automatically by `PluginCore.readAiSkills()` when injecting into the Agent prompt:

```markdown
---
name: 私人电台情绪选曲指南
description: 指导 AI Agent 调用私人电台具名工具完成情绪选曲
---

1. 将用户描述的听歌场景映射为 `mood` 枚举值（`focus`、`relax` 或 `energetic`）。
2. 调用 `radio_recommend_by_mood` 获取电台推荐列表，无需猜测额外字段。
3. 若用户希望立即播放返回结果中的公开歌曲，再结合宿主搜歌/点播工具完成衔接。
```

### 3. `src/index.ts`

```ts
import { definePlugin } from '@shiqianjiang/ceru-plugin-sdk'

interface MoodRecommendInput {
  mood: 'focus' | 'relax' | 'energetic'
  limit: number
}

export default definePlugin((ctx) => {
  ctx.aiTools.register<MoodRecommendInput>('mood.recommend', async (input, operation) => {
    operation.signal.throwIfAborted()
    const pool = {
      focus: ['Rainy Study Desk', 'Midnight Tape Loop', 'Quiet Library'],
      relax: ['Warm Sunset Breeze', 'Coastline Cafe', 'Soft Vinyl'],
      energetic: ['Morning Sprint', 'Neon Arcade', 'Skyline Drive'],
    }[input.mood]

    return {
      mood: input.mood,
      tracks: pool.slice(0, input.limit).map((title, index) => ({
        id: `${input.mood}-${index + 1}`,
        title,
      })),
    }
  })
})
```

## Verification checklist · 验收步骤

1. Run `npm run typecheck && npm run build && npm run validate` — `ceru-plugin-issuer` checks tool name format, `inputSchema` bounds, `skill.tools` cross-references, and bundled `SKILL.md` text size (`<= 64 KiB`).
2. Load `dist/plugin.js` in CeruMusic developer mode and open **小酱助手**:
   - In **工具权限 → 插件扩展**, confirm `私人电台智能扩展 · 按心情抽取私人电台曲目` appears with its explicit tool code `radio_recommend_by_mood` and policy controls (`自动 / 询问 / 关闭`).
   - In **习惯与技能 → 插件扩展技能**, confirm `私人电台情绪选曲指南` appears with the plugin badge, `radio_recommend_by_mood` chip, **试试** button, and enable/disable switch.
3. Click **试试** (or send the prompt) and verify in **插件管理 → 日志** that `CALL ai:mood.recommend` completes and disabling the plugin removes both the tool and skill immediately.

---

## Calling Host AI Services, Whole UI & Modular Widgets (`ctx.ai.*` + `useHostComponents()`) · 在插件中调用宿主 AI API、整套 UI 与独立部件

Plugins that need custom AI tasks (lyric translation/commentary, playlist tagging, metadata extraction, interactive prompt/question cards, or Copilot workflows) **do not** need to bundle OpenAI/DeepSeek SDKs, store user API keys, or build AI UI from scratch.

### 1. Readiness Diagnostics, AI Type & Privacy Boundary (No Permission Prompt Needed)

- `await ctx.ai.getStatus(call?)` requires **no `ai.use` permission prompt** (backwards-compatible if `call` is passed) and `ctx.events.on('ai.changed', status => ...)` pushes live updates whenever the user toggles or reconfigures Host AI.
- Returned `HostAiStatus` tells the plugin **why** AI is ready or unavailable and **what type** of AI the Host runs:
  - Readiness: `configured: boolean`, `enabled: boolean`, `state: 'ready' | 'disabled' | 'missing_api_key' | 'missing_base_url' | 'missing_model'`, `reason?: string`.
  - Host AI type: `provider` (`'deepseek' | 'openai' | 'anthropic' | 'google' | 'siliconflow' | 'openrouter' | 'ollama' | 'custom'`), `providerLabel`, `protocol` (`'deepseek' | 'openai' | 'anthropic' | 'google' | 'openai-compatible'`), `deployment` (`'cloud' | 'local' | 'custom'`), `billingMode` (`'metered_api' | 'free_local' | 'custom_endpoint'`), `requiresApiKey`, `hasApiKey`, `hasBaseUrl`, `model`, `capabilities` (`{ streaming, jsonOutput, multiTurn, copilot }`).
- **Strict sensitive-information isolation (`CORE` + Host enforced)**:
  - Plugins can **never** read `apiKey`, `baseURL`, saved `profiles`, the user's private long-term memory (`customInstructions`), Copilot chat `sessions`/`messages`, or internal `sessionId`.
  - Upstream SDK/network errors and model labels are automatically scrubbed so private gateway URLs, query tokens, Bearer headers, API keys (`sk-...`, `AIza...`), and local paths never leak to plugins.
- **Explicit Host billing / fee warning**:
  - When a plugin requests `"ai.use"` (`manifest.uses.permissions`), CeruMusic's permission modal and Settings permission dialog explicitly warn the user that calls consume their configured AI tokens and may incur third-party API fees (`metered_api`), advising careful verification.

### 2. `ctx.ai.*` Method Matrix (APIs, Whole UIs & Standalone UI Parts)

Check `(await ctx.capabilities.get('ai')).methods` when targeting older desktop releases.

| Category | Method | Permission | Purpose |
| --- | --- | --- | --- |
| Diagnostics | `ctx.ai.getStatus(call?)` | *(none)* | Inspect `{ configured, enabled, state, reason?, provider, providerLabel, protocol, deployment, billingMode, requiresApiKey, hasApiKey, hasBaseUrl, model, capabilities }`. |
| Settings UI | `ctx.ai.openSettings(operation?)` | *(none)* | Opens CeruMusic's native AI configuration page (`/settings?category=ai`). |
| Pure API | `ctx.ai.generate(request, call)` | `ai.use` | Single-turn generation `{ prompt, system?, temperature?, maxOutputChars?, maxOutputTokens? }` -> `{ text, model? }` (v2/v3 backwards-compatible). |
| Pure API | `ctx.ai.chat(request, call)` | `ai.use` | Multi-turn stateless chat `{ system?, messages: [{ role: 'user' \| 'assistant', content }], temperature?, maxOutputChars?, maxOutputTokens? }` -> `{ text, model }`. |
| Pure API | `ctx.ai.generateJson<T>(request, call)` | `ai.use` | Structured JSON extraction/generation `{ prompt, system?, schema?, temperature?, maxOutputTokens? }` -> `{ data: T, rawText, model }`. Validated by both Host and `CORE` when `schema` (`AIToolSchemaNode`) is provided. |
| Modular UI Part | `ctx.ai.promptInput(request, operation?)` | *(none)* | Standalone Host prompt composer modal with optional inspiration chips (`{ title?, description?, placeholder?, initialValue?, suggestions?, submitText? }`) -> `{ submitted, prompt }`. |
| Modular UI Part | `ctx.ai.askQuestions(request, operation?)` | *(none)* | Standalone structured single/multi-select + custom-input questionnaire card (`{ title?, description?, questions, submitText?, allowSkip? }`) -> `{ action: 'submit' \| 'skip' \| 'cancelled', answers }`. |
| Modular UI Part | `ctx.ai.pickOption(request, operation?)` | *(none)* | Standalone quick option selector modal (`{ title, description?, options }`) -> `{ selected, value }`. |
| Whole AI UI | `ctx.ai.askDialog(request, call)` | `ai.use` | Encapsulated streaming Markdown AI assistant modal (`{ title?, description?, prompt, system?, confirmText?, editable? }`) with Stop/Retry/Copy, inline editing, and unconfigured guidance -> `{ accepted, text, model }`. |
| Whole AI UI | `ctx.ai.openCopilot(options, call)` | `ai.use` | Opens Host Copilot drawer/studio (`{ prompt?, autoSend?, newSession?, sessionTitle?, tab?, studio? }`) -> `{ opened, configured, sent }` (never exposes internal `sessionId` or chat history). |

### 3. Modular Vue AI Component Parts (`useHostComponents()`)

Inside `kind: "component"` Vue views, plugins can assemble custom AI layouts from individual Host-styled parts without writing CSS:

- `AiStatusBanner`: Displays readiness/disabled/missing-key state + AI type badge (`providerLabel · model · 本地免计费 / 按量计费 API`) and emits `@configure` when the user clicks to open Host AI settings.
- `AiPromptInput`: Prompt textarea (`v-model` / `modelValue`), inspiration `suggestions` chips, `Enter` submit (`Shift+Enter` newline), `loading` state, `@submit` / `@stop`, or declarative `action="actionId"`.
- `AiQuestionCard`: Structured single/multi-select + custom free-text questionnaire card (`questions`, `allowSkip`, `@submit="answers => ..."`, `@skip`).
- `AiOptionPills`: Compact pill selector (`title`, `options`, `selected`, `@select="value => ..."`).
- `AiMessageCard`: Safe Markdown message bubble/card (`text`, `title`, `model`, `streaming`, `error`, built-in Copy & `@retry`).

### Example: Readiness Check + Modular Questionnaire Widget + JSON API + Streaming Dialog

```ts
// manifest.uses.permissions: [{ "key": "ai", "name": "ai.use", "reason": "使用宿主 AI 生成歌词导读与曲风标签" }]
ctx.actions.register('analyze-track', async (trackTitle, operation) => {
  // 1) Inspect Host AI status & AI type without triggering any permission dialog
  const status = await ctx.ai.getStatus()
  if (!status.configured) {
    // status.state: 'disabled' | 'missing_api_key' | 'missing_base_url' | 'missing_model'
    await ctx.ai.openSettings(operation)
    return { configured: false, state: status.state, reason: status.reason }
  }

  // 2) Modular UI part: collect user preference via Host structured question card before spending tokens
  const pref = await ctx.ai.askQuestions(
    {
      title: '定制导读风格',
      questions: [
        {
          id: 'tone',
          question: '希望采用哪种乐评语气？',
          options: [
            { label: '电台夜话', value: 'radio', description: '温暖克制、富有画面感' },
            { label: '乐理剖析', value: 'theory', description: '聚焦编曲配器与律动' },
          ],
        },
      ],
    },
    operation,
  )
  if (pref.action === 'cancelled') return { cancelled: true }
  const tone = String(pref.answers.tone || 'radio')

  const aiCall = { permissionKey: 'ai', operation }

  // 3) Pure encapsulated structured JSON API (validated by CORE against schema)
  const tags = await ctx.ai.generateJson<{ mood: string; tags: string[] }>(
    {
      system: '你是资深音乐分类编辑。',
      prompt: `请为歌曲《${String(trackTitle)}》提取主情绪与 3 个风格标签。`,
      schema: {
        type: 'object',
        properties: {
          mood: { type: 'string', minLength: 1, maxLength: 32 },
          tags: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 5 },
        },
        required: ['mood', 'tags'],
        additionalProperties: false,
      },
    },
    aiCall,
  )

  // 4) Whole encapsulated Host streaming AI dialog UI
  const review = await ctx.ai.askDialog(
    {
      title: `AI 乐评导读 · ${String(trackTitle)}`,
      prompt: `请按「${tone}」风格、结合标签（${tags.data.tags.join('、')}）为《${String(trackTitle)}》写一段 150 字以内的导读。`,
      confirmText: '保存导读',
      editable: true,
    },
    aiCall,
  )

  return { provider: status.provider, billingMode: status.billingMode, tags: tags.data, accepted: review.accepted, text: review.text }
})
```
