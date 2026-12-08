# Project, identifiers and build · 工程、标识符与构建

For an existing plugin start from its manifest and entry point. A hand-written v3 JS file can export a static `exports.manifest`, a Logic entry `exports.activate` and any `exports.surfaces`. Preserve that format when fixing a single-file plugin. The host resolves a fixed set of built-in module names. Bundle third-party dependencies when the published file needs them. [Hand-written v3 fixture](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/examples/handwritten/plugin.js) · [Host modules](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/docs/HOST-SERVICES.md)

For a scaffolded project inspect the lockfile and mapped source. For a new v3 project choose the template in the task table and run the scaffold from its parent directory. Example for a TypeScript source plugin:

```sh
npx --yes create-ceru-plugin@3.0.1 my-source --template source --lang ts
cd my-source
npm install
npm ls @shiqianjiang/ceru-plugin-cli @shiqianjiang/ceru-plugin-sdk
```

**JS / TS.** Use `--lang js` for JavaScript. The `source/js` template uses ES modules and JSDoc. Keep TS-only syntax such as `import type`, type parameters, `satisfies` and `as const` out of JS files. For config autocomplete use the template's `@typedef {import('@ceru/plugin-config').PluginConfig}` in JS or `import type { PluginConfig } from '@ceru/plugin-config'` in TS. The CLI generates the declaration under `.ceru-dev/types/` during typecheck/build. The JS template sets `allowJs: true`, `checkJs: false`. Verify runtime behavior in both languages.

## Follow the identifier to its consumer · ID 对哪一端

| Identifier | Declared in the project | Consumer |
| --- | --- | --- |
| Plugin identity | `manifest.id` | Installed identity, `ctx.plugin.id`, private resource ownership. Preserve it across updates. |
| Logic module | `manifest.entry.logic.module` (e.g. `logic.main`) | Top-level `entries["logic.main"]` points to the source file. The desktop loads the built Logic. |
| Provider / importer | `manifest.provides.providers[].id` / `importers[].id` | First argument to `ctx.providers.register` / `ctx.playlistImporters.register`. A method name such as `tracks.search` identifies the implementation inside the provider. |
| Action | `manifest.provides.actions[].id` | `ctx.actions.register(id, handler)`. A component calls that action via `useAction(id)`. |
| AI Agent tool | `manifest.provides.aiTools[].id` and `.name` | `ctx.aiTools.register(id, handler)` (or `"action"` fallback). The Host AI Agent invokes the tool by its explicit `snake_case` `.name` after `PluginCore` validates `inputSchema`. |
| AI Agent skill | `manifest.provides.aiSkills[].id` and `.resource` / `.instructions` | Relative `.md` path in `resource` auto-bundles into `resources`; Host AI Agent loads the skill into **插件扩展技能** while the plugin is enabled. |
| Page, view, view module | `manifest.ui.pages[].id` → `page.view` → `manifest.entry.views[].id` → `view.module` | Open a page with its page ID. Send state to the view ID. Map web/component module IDs to source files via `entries`. Native views use their declared descriptor. |
| Permission declaration | `manifest.uses.permissions[].key` and `.name` | The author chooses the key, for example `catalog-http`. The name is a capability such as `network.request`. Pass the key to calls accepting `permissionKey`. |

**配置。** The build file's top-level `config` is packaged into the manifest defaults. Define it in one place. Source files and output belong to top-level project settings such as `entries` and `output`. Only declare contributions you implement or existing users rely on. Defaults embedded in a distributed JS file can be read by its recipient.

## Build evidence · 每一步能证明什么

1. `npm run check:compat` checks declared versions and regions against `bundled-runtime-reference`. With the target desktop's profile use `npm run check:compat -- --host ../ceru-host.json --json` and look for `host-profile`.
2. `npm run typecheck` reads the project and generates config types. The Vue framework path also runs Vue type checking. It does not produce a new distribution file. `npm run build` checks, bundles, re-reads the encoded artifact and writes the selected output atomically.
3. `npm run validate` reads the JS named by the script. If you change `output`, validate the actual path, for example `npx --no-install ceru-plugin validate dist/custom.js --json`. A pre-existing JS can still validate after a failed new build.
4. `npm run dev` watches files. Wait for a fresh `CERU_BUILD_READY` for the file you add in the desktop developer panel. `CERU_ERROR` means that edit failed. `preview` prints installation guidance. Use [Verification](verification.md) for desktop acceptance.

**Source check.** [loadProject, projectProgram and buildProject](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/cli/src/project.ts) · [Compatibility](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/cli/src/compatibility.ts) · [Watcher](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/cli/src/dev.ts) · [JS config](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/cli/templates/source/js/tsconfig.json) · [Desktop descriptor extraction](https://github.com/timeshiftsauce/CeruMusic/blob/v2.6.1/src/main/services/plugin/v3/manifest.ts)
