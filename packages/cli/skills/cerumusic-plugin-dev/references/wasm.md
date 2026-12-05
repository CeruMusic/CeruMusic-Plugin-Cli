# Embed WebAssembly in a v3 plugin · 嵌入 WASM

The CLI reads a compiled `.wasm` at build time and embeds its bytes in the final plugin JS. In the running plugin, ordinary v3 sandbox Logic loads it with `await ctx.wasm.instantiate(resourceId)`. The result contains `module` and `instance`. Loading an embedded module for local computation requires no permission declaration. A desktop user installs the JS file.

## Run a module with a known result · 从文件到桌面结果

This exercise extends the [sidebar example](views.md#fixture). The original [WAT source](../examples/wasm/pcm-frames.wat) exports `complete_frames(i32) -> i32` with no imports. Its argument is a nonnegative byte count in the unsigned 32-bit range. Stereo 16-bit PCM uses four bytes per frame, so 22 bytes contain five whole frames and two leftover bytes. The function expects the PCM **payload length**. A WAV file's total length includes headers.

1. Run `npx --yes create-ceru-plugin@3.0.1 pcm-frames --template page-extension --lang js`. Enter `pcm-frames` and run `npm install`. Use this fresh project for practice.
2. Copy the [sidebar manifest](../examples/component-page/ceru.plugin.json) to `ceru.plugin.json`, [Sample.vue](../examples/component-page/Sample.vue) to `src/Sample.vue` and the [WASM Logic entry](../examples/wasm/index.js) to `src/index.js`. In the manifest set `manifest.id` to `tutorial.pcm-frames` and the first sidebar page's `title` to `PCM frame count` at `manifest.ui.pages[0].title`. This gives the practice plugin its own installation identity.
3. Create `resources/` in the project root and copy the compiled [pcm-frames.wasm](../examples/wasm/pcm-frames.wasm) into it. If viewing that file on GitHub, download the **raw** binary. Merge this JSON fragment into the project configuration. Put `resources` at the **top level** of `ceru.plugin.json`, alongside `entries` and `output`. Preserve existing resource entries.

   ```json
   {
     "resources": {
       "pcm-frames": {
         "path": "resources/pcm-frames.wasm",
         "type": "base64",
         "mime": "application/wasm"
       }
     }
   }
   ```

4. Run `npm run typecheck`, `npm run build` and `npm run validate`. The validator's `resources` array should include `"pcm-frames"`. Install and enable the resulting `dist/plugin.js` in a v3 desktop. Open **PCM frame count** in the sidebar and click **Show fixture label**. Expect **22 bytes = 5 complete frames**. This click exercises the Wasm export in Logic and sends its result to the view.

To change the calculation, copy the WAT source to `resources/pcm-frames.wat`. WAT is WebAssembly text format. Compile it with WABT from the project root, then repeat the build and desktop check.

```sh
npx --yes --package=wabt@1.0.39 wat2wasm resources/pcm-frames.wat -o resources/pcm-frames.wasm
```

## Adapt the example · 换成自己的模块

| Decision | Contract to check |
| --- | --- |
| Which name goes where? | `resources/pcm-frames.wasm` is the build-time file path. `pcm-frames` is the resource ID passed to the SDK. `complete_frames` is the compiled module's export. Keep all three aligned with their respective declarations. |
| My module needs imports | Read its WAT, compiler-generated bindings or ABI documentation for the exact import module, field names, signatures and memory ownership. `ctx.wasm.instantiate(id)` defaults to an empty import object. Supply required imports as the second argument. Modules that expect WASI or browser/Node glue require a compatible implementation of their imports. |
| Where does it execute? | Instantiate in active plugin Logic. Lifecycle-only workers reject this API. For a page or player region, call a Logic action and send back serializable display data. The issuer rejects direct `WebAssembly` references in component modules used by `ui.regions`. |
| Is this a playback byte transform? | For on-the-fly audio transformation, use `ctx.streams.registerTransform(id, factory)`, declare and obtain `streams.transform`, and return the registered ID in the resolve result's `stream.transform`. Keep state per stream when calls or seeks overlap. Use a seekable transform only when it can start correctly at the requested offset. The official `encrypted-source` scaffold includes a synthetic audio example in JS and TS. |
| Loading failed | For `Unknown WebAssembly resource`, inspect the validated JS resource ID, `type` and exact MIME. A compile error calls for checking the binary bytes. A link error calls for comparing the actual import object with the compiled ABI. Use original or licensed modules and retain the relevant notices. |

[SDK signature](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/sdk/src/wasm.ts) · [CLI resource packaging](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/cli/src/project.ts) · [Core sandbox loader](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/core/runtime/sandbox.ts) · [Region component policy](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/issuer/src/component-policy.ts) · [Audio transform template](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/cli/templates/encrypted-source/ts/src/demo.ts)
