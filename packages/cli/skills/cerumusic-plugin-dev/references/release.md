# Release a plugin · 从本地成品到用户可安装的版本

Begin with the user's agreed channel and the JS that passed acceptance. This workflow distributes a **user plugin**. The SDK and CLI have a separate npm release process maintained by the tooling team.

## Prepare the release candidate · 准备最终文件

1. Preserve the published `manifest.id` on updates. Choose the intended new version and supported desktop/API range. Build from the agreed code with the project's locked dependencies. Inspect the actual output path. If signing is part of this release, sign first and perform all final checks on the signed bytes.
2. From the plugin project run `npx --no-install ceru-plugin validate dist/plugin.js --json` (substitute the final path). Check `id`, `version`, `manifestVersion`, modules, signature state and whether it is personalized. For a public release use a distributable artifact with no private configuration. The validator's `codeDigest` describes code content. A catalog's `sha256` covers the **entire downloadable file**, including any signature.
3. Calculate the file SHA-256. This Node command works in PowerShell and POSIX shells when run in the plugin project.

   ```sh
   node -e "const fs=require('node:fs'),c=require('node:crypto'); console.log(c.createHash('sha256').update(fs.readFileSync(process.argv[1])).digest('hex'))" dist/plugin.js
   ```

4. In the author's plugin README or release notes, describe the feature, where to find it in the desktop, compatible versions tested, required grants and their purpose, how users configure their own accounts if relevant, install/update steps, and a feedback link. Identify any untested platform or external service. Confirm licenses for bundled resources.

## When the author signs a release · 作者签名与定向交付

Use the author's existing publisher key for routine updates. For a first local rehearsal only, generate a fresh pair in a private directory outside the project. Run these commands from the practice project, substituting the actual key prefix and artifact path:

```sh
npx --no-install ceru-plugin keygen --out ../practice-keys/publisher
npx --no-install ceru-plugin sign dist/plugin.js --key ../practice-keys/publisher.private.pem --out dist/plugin.signed.js
npx --no-install ceru-plugin validate dist/plugin.signed.js --trusted-key ../practice-keys/publisher.public.pem --json
```

Expect `signature: "verified-trusted"` for that public key and `personalized: false`. Deliver and hash the signed file. A recipient verifies the publisher against a public key obtained through a trusted channel. Keep private keys outside the plugin and its repository.

For an explicitly requested per-recipient delivery, the publisher uses `template` with its private key and the authorized issuer's **public** key. The issuer uses `issue` with its own **private** key and the recipient's configuration. Validate that output and check `personalized: true`. Its recipient can read the delivered config. Keep individualized files in the agreed private channel. [CLI flags and implementation](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/cli/src/index.ts)

## Deliver through the chosen channel · 选择发放渠道

| User's destination | Action and completion evidence |
| --- | --- |
| Local or private delivery | Give the intended recipient the final file or authorized private download, version, digest and install steps. Test access as that intended recipient where possible. |
| Author's GitHub Release or download site | Use the author's specified repository/site and version. Attach the validated JS to the release or publish it at a versioned HTTPS URL. Check the published asset link and digest. Use the target repository's own release procedure. |
| Community catalog / 社区订阅 | Submit a finished plugin under `plugins/v3/<manifest.id>/` in `CeruMusic/CeruMusic-Plugin-Template` (v2 uses `plugins/v2/`). Follow the catalog steps below. A submitted PR is pending review. Verify the live index after merge. |

Build and prepare the submission when publishing details are missing. Ask only for the concrete missing destination, authority or account access. Use an existing authorization for its specified channel. A request to test locally does not authorize publishing. If another maintainer owns approval, report the PR and the remaining review.

### Community catalog · 生成并核对索引

Include `plugin.json`, installation README and applicable notices. Set `id`, `name`, `version`, `description`, `author`, `license` and the submission page URL in `source`. `sourceCode` is optional and points to the author's own public source repository. Align the submitted ID and version with the artifact. Choose either local `entry` for the uploaded JS, or a fixed HTTPS `download` with full-file `sha256` and numeric `apiVersion`.

Run these commands from the **catalog repository**. Inspect the generated index changes and update the directory listing as requested in its contribution guide.

```sh
npm ci --ignore-scripts
npm test -- --write-index
npm test
```

Submit the scoped contribution with the actual tests, permissions, version and artifact details. The catalog validator performs static checks and does not run the plugin's business logic. [Catalog submission rules](https://github.com/CeruMusic/CeruMusic-Plugin-Template/blob/main/CONTRIBUTING.md) · [Index generator and validation](https://github.com/CeruMusic/CeruMusic-Plugin-Template/blob/main/scripts/validate-contributions.mjs)

## Verify the released bytes · 上线后回读

1. Fetch the exact download path an end user will use into a new directory. For catalog distribution, read the appropriate live index, find the matching plugin ID, version and API version, and follow its `download` field. [v3 subscription index](https://raw.githubusercontent.com/CeruMusic/CeruMusic-Plugin-Template/main/plugins/index.v3.json)
2. Compute SHA-256 on the downloaded bytes and compare it with the release candidate and, for the catalog, the index. Run the project's CLI validator against this downloaded file. A successful HTTP status alone can also describe an HTML error or sign-in page.
3. In a test desktop profile use ordinary plugin installation, enable it, then repeat the intake acceptance example. For an update, exercise the upgrade from the previous supported version with existing data as applicable. If a hash, ID or behavior differs, identify the affected asset, fix or withdraw it through the authorized channel, then verify the corrected release.
4. Hand off the usable URL or private delivery path, version, digest, installation entry point and observed result. Distinguish “artifact built”, “submitted for review”, “published and downloadable” and “downloaded copy tested in desktop”. Keep any outstanding verification explicit.

**Source check.** [CLI validate and sign](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/cli/src/index.ts) · [Desktop installation and upgrade procedure](https://github.com/timeshiftsauce/CeruMusic/blob/v2.6.1/docs/guide/plugins/v3/publishing.md)

For an in-plugin update prompt, Logic can call `ctx.ui.pluginUpdate.request({ version, url, notes })` using the approved release URL. Inspect the returned `accepted`, `updated` and optional `queued`. Report an installed update only after the host confirms installation. Verify the actual installed version and migrated state after the update. [SDK update receipt](https://github.com/CeruMusic/CeruMusic-Plugin-Cli/blob/v3.0.1/packages/sdk/src/index.ts)
