import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  encodeArtifact,
  readArtifact,
  validateAiToolInputSchema,
  validateManifest,
} from '../packages/issuer/dist/index.js'
import { PluginCore } from '../packages/core/dist/index.js'
import { NodePluginSandbox } from '../packages/core/dist/node.js'
import { buildProject } from '../packages/cli/dist/index.js'

function baseManifest(overrides = {}) {
  return {
    manifestVersion: 3,
    id: 'test.ai-capabilities',
    name: 'AI Capabilities Test',
    version: '1.0.0',
    engines: { hostApi: '^3.1.0', logicRuntime: 'ceru-js@1' },
    entry: { logic: { module: 'logic.main' } },
    ...overrides,
  }
}

test('Issuer enforces strict AI tool naming, schema safety (no ReDoS pattern / prototype keys), and skill cross-references', () => {
  // Valid declaration passes
  const valid = baseManifest({
    provides: {
      actions: [{ id: 'sync.library', title: 'Sync Library' }],
      aiTools: [
        {
          id: 'mood.recommend',
          name: 'radio_recommend_by_mood',
          title: 'Recommend by Mood',
          description: 'Pick tracks matching a mood tag',
          risk: 'read',
          confirmation: 'auto',
          inputSchema: {
            type: 'object',
            properties: {
              mood: { type: 'string', enum: ['focus', 'relax'] },
              limit: { type: 'integer', minimum: 1, maximum: 10, default: 3 },
            },
            required: ['mood'],
            additionalProperties: false,
          },
        },
        {
          id: 'sync.tool',
          name: 'radio_sync_library',
          title: 'Sync Radio Library',
          description: 'Delegate to sync.library action',
          action: 'sync.library',
          risk: 'destructive',
        },
      ],
      aiSkills: [
        {
          id: 'mood-dj',
          name: 'Mood DJ Guide',
          description: 'When the user asks for mood tracks',
          instructions: 'Call `radio_recommend_by_mood` with focus or relax.',
          triggers: ['心情电台'],
          tools: ['mood.recommend', 'radio_sync_library'],
        },
      ],
    },
  })
  assert.doesNotThrow(() => validateManifest(valid))

  // Rejects double underscores reserved for Host collision namespacing
  assert.throws(
    () =>
      validateManifest(
        baseManifest({
          provides: {
            aiTools: [
              {
                id: 'bad',
                name: 'radio__bad_name',
                title: 'Bad',
                description: 'Double underscore',
              },
            ],
          },
        }),
      ),
    /double underscores "__" are reserved/,
  )

  // Rejects duplicate tool names within a plugin
  assert.throws(
    () =>
      validateManifest(
        baseManifest({
          provides: {
            aiTools: [
              { id: 't1', name: 'same_name', title: 'T1', description: 'One' },
              { id: 't2', name: 'same_name', title: 'T2', description: 'Two' },
            ],
          },
        }),
      ),
    /Duplicate aiTools name/,
  )

  // Rejects ReDoS `pattern` and external `$ref` in inputSchema
  assert.throws(
    () =>
      validateAiToolInputSchema({
        type: 'object',
        properties: {
          query: { type: 'string', pattern: '(a+)+$' },
        },
      }),
    /unknown field pattern/,
  )
  assert.throws(
    () =>
      validateAiToolInputSchema({
        type: 'object',
        properties: {
          item: { $ref: 'https://evil.example/schema.json' },
        },
      }),
    /unknown field \$ref/,
  )

  // Rejects `required` referencing an undeclared property & min > max bounds
  assert.throws(
    () =>
      validateAiToolInputSchema({
        type: 'object',
        properties: { mood: { type: 'string' } },
        required: ['missing_field'],
      }),
    /references undeclared property "missing_field"/,
  )
  assert.throws(
    () =>
      validateAiToolInputSchema({
        type: 'object',
        properties: { count: { type: 'integer', minimum: 10, maximum: 2 } },
      }),
    /minimum cannot exceed maximum/,
  )

  // Rejects aiTools referencing an undeclared action
  assert.throws(
    () =>
      validateManifest(
        baseManifest({
          provides: {
            aiTools: [
              {
                id: 'orphan',
                name: 'radio_orphan',
                title: 'Orphan',
                description: 'Missing action',
                action: 'nonexistent.action',
              },
            ],
          },
        }),
      ),
    /Unknown aiTools action "nonexistent\.action"/,
  )

  // Rejects aiSkills with both resource and instructions, neither, or unknown tool reference
  assert.throws(
    () =>
      validateManifest(
        baseManifest({
          provides: {
            aiSkills: [
              {
                id: 'ambiguous',
                name: 'Ambiguous',
                description: 'Both set',
                resource: 'skill.md',
                instructions: 'Inline too',
              },
            ],
          },
        }),
      ),
    /either "resource" or "instructions"/,
  )
  assert.throws(
    () =>
      validateManifest(
        baseManifest({
          provides: {
            aiSkills: [
              {
                id: 'unknown-tool-ref',
                name: 'Unknown Tool Ref',
                description: 'Bad tool ref',
                instructions: 'Step 1',
                tools: ['undeclared_tool'],
              },
            ],
          },
        }),
      ),
    /Unknown AI tool "undeclared_tool"/,
  )

  // Rejects missing or oversized (> 64 KiB) skill text resource in artifact body
  const skillResourceManifest = baseManifest({
    provides: {
      aiSkills: [
        {
          id: 'doc',
          name: 'Doc Skill',
          description: 'Reads resource',
          resource: 'skill.doc',
        },
      ],
    },
  })
  const missingResBytes = encodeArtifact(
    { formatVersion: 2, syntax: 'js', manifest: skillResourceManifest, signature: null },
    'const main = async function(ctx) {};\nconst resources = {};\nexports.activate = main;\nexports.resources = resources;\n',
  )
  assert.throws(() => readArtifact(missingResBytes), /requires a non-empty text resource/)

  const oversizedText = 'x'.repeat(65 * 1024)
  const oversizedBytes = encodeArtifact(
    { formatVersion: 2, syntax: 'js', manifest: skillResourceManifest, signature: null },
    `const main = async function(ctx) {};\nconst resources = { "skill.doc": { type: "text", value: ${JSON.stringify(oversizedText)} } };\nexports.activate = main;\nexports.resources = resources;\n`,
  )
  assert.throws(() => readArtifact(oversizedBytes), /exceeds 64 KiB limit/)
})

test('PluginCore + NodePluginSandbox validate inputs, hydrate defaults, enforce deadlines/output caps, and resolve skills', async () => {
  const manifest = baseManifest({
    provides: {
      actions: [{ id: 'legacy.ping', title: 'Legacy Ping' }],
      aiTools: [
        {
          id: 'mood.recommend',
          name: 'radio_recommend_by_mood',
          title: 'Recommend by Mood',
          description: 'Pick tracks matching a mood tag',
          risk: 'read',
          inputSchema: {
            type: 'object',
            properties: {
              mood: { type: 'string', enum: ['focus', 'relax'] },
              limit: { type: 'integer', minimum: 1, maximum: 5, default: 2 },
            },
            required: ['mood'],
            additionalProperties: false,
          },
        },
        {
          id: 'delegated.ping',
          name: 'radio_delegated_ping',
          title: 'Delegated Action Tool',
          description: 'Backed by provides.actions',
          action: 'legacy.ping',
          risk: 'destructive',
          inputSchema: {
            type: 'object',
            properties: {
              tag: { type: 'string', minLength: 1, maxLength: 16, default: 'ok' },
            },
            additionalProperties: false,
          },
        },
        {
          id: 'hang.forever',
          name: 'radio_hang_forever',
          title: 'Hang Forever',
          description: 'Simulates an unresponsive plugin tool',
        },
        {
          id: 'huge.output',
          name: 'radio_huge_output',
          title: 'Huge Output',
          description: 'Simulates runaway output payload',
        },
      ],
      aiSkills: [
        {
          id: 'mood-dj',
          name: 'Mood DJ Guide',
          description: 'Mood selection SOP',
          resource: 'skill.mood',
          triggers: ['心情'],
          tools: ['mood.recommend', 'delegated.ping'],
        },
      ],
    },
  })

  const skillMarkdown =
    '---\nname: Frontmatter Title\ndescription: Stripped header\n---\n\nUse `radio_recommend_by_mood` first.\u0000\r\nThen confirm.'
  const body = `
const main = async function(ctx) {
  let undeclaredRejected = false;
  try {
    ctx.aiTools.register("not.declared", async () => ({}));
  } catch {
    undeclaredRejected = true;
  }
  ctx.actions.register("legacy.ping", async (input) => ({ via: "action", tag: input.tag, undeclaredRejected }));
  ctx.aiTools.register("mood.recommend", async (input, operation) => {
    operation.signal.throwIfAborted();
    return {
      mood: input.mood,
      limit: input.limit,
      items: ["Track 1", "Track 2", "Track 3"].slice(0, input.limit),
    };
  });
  ctx.aiTools.register("hang.forever", async () => new Promise(() => {}));
  ctx.aiTools.register("huge.output", async () => ({ blob: "A".repeat(4096) }));
};
const resources = {
  "skill.mood": { type: "text", value: ${JSON.stringify(skillMarkdown)} }
};
exports.activate = main;
exports.resources = resources;
`
  const encoded = encodeArtifact(
    { formatVersion: 2, syntax: 'js', manifest, signature: null },
    body,
  )
  const parsedArtifact = readArtifact(encoded)

  let sandbox
  const core = await PluginCore.load(encoded, {
    maxAiToolOutputBytes: 1024,
    host: {
      async activate(artifact, context) {
        sandbox = new NodePluginSandbox(
          async () => {
            throw new Error('No RPC expected')
          },
          (type, data) => {
            if (type === 'register' && data.kind === 'action') {
              context.actions.register(data.id, (input, op) =>
                sandbox.invoke('action', data.id, '', [input], op.signal, op.id),
              )
            } else if (type === 'register' && data.kind === 'ai-tool') {
              context.aiTools.register(data.id, (input, op) =>
                sandbox.invoke('ai-tool', data.id, '', [input], op.signal, op.id),
              )
            }
          },
        )
        await sandbox.start(artifact)
        return () => sandbox.dispose()
      },
    },
  })

  try {
    // 1. Snapshot & listAiTools include both direct and action-delegated tools
    const activeTools = core.listAiTools()
    assert.deepEqual(
      activeTools.map((t) => t.name),
      [
        'radio_recommend_by_mood',
        'radio_delegated_ping',
        'radio_hang_forever',
        'radio_huge_output',
      ],
    )
    // Destructive risk automatically forces confirmation = 'confirm'
    const delegatedMeta = activeTools.find((t) => t.id === 'delegated.ping')
    assert.equal(delegatedMeta.confirmation, 'confirm')

    // 2. Default parameter hydration + strict execution through NodePluginSandbox
    const res = await core.invokeAiTool('mood.recommend', { mood: 'focus' })
    assert.deepEqual(res, {
      mood: 'focus',
      limit: 2,
      items: ['Track 1', 'Track 2'],
    })

    // 3. Action-delegated AI tool works seamlessly & verified sandbox rejected undeclared registration
    const delegatedRes = await core.invokeAiTool('radio_delegated_ping', undefined)
    assert.deepEqual(delegatedRes, {
      via: 'action',
      tag: 'ok',
      undeclaredRejected: true,
    })

    // 4. Rejects invalid inputs BEFORE reaching worker code
    await assert.rejects(
      core.invokeAiTool('mood.recommend', {}),
      /missing required field "mood"/,
    )
    await assert.rejects(
      core.invokeAiTool('mood.recommend', { mood: 'angry' }),
      /expected one of/,
    )
    await assert.rejects(
      core.invokeAiTool('mood.recommend', { mood: 'focus', limit: 99 }),
      /must be <= 5/,
    )
    await assert.rejects(
      core.invokeAiTool('mood.recommend', { mood: 'focus', extraField: true }),
      /unexpected field "extraField"/,
    )
    await assert.rejects(
      core.invokeAiTool('mood.recommend', ['not-an-object']),
      /root arguments must be a JSON object/,
    )

    // 5. Enforces OperationContext deadline even when plugin tool hangs completely
    await assert.rejects(
      core.invokeAiTool(
        'hang.forever',
        {},
        {
          id: 'op-short-timeout',
          deadlineAt: Date.now() + 60,
          signal: new AbortController().signal,
        },
      ),
      /timed out/,
    )

    // 6. Enforces maxAiToolOutputBytes against runaway outputs
    await assert.rejects(
      core.invokeAiTool('huge.output', {}),
      /output exceeds maximum size/,
    )

    // 7. Resolves AI skills, strips YAML frontmatter & NUL chars, and maps tool IDs -> canonical names
    const skills = core.readAiSkills()
    assert.equal(skills.length, 1)
    assert.equal(skills[0].id, 'mood-dj')
    assert.equal(skills[0].content, 'Use `radio_recommend_by_mood` first.\nThen confirm.')
    assert.deepEqual(skills[0].tools, ['radio_recommend_by_mood', 'radio_delegated_ping'])
  } finally {
    await core.dispose()
  }

  // 8. Post-dispose invocations fail deterministically and return empty collections
  assert.deepEqual(core.listAiTools(), [])
  assert.deepEqual(core.readAiSkills(), [])
  await assert.rejects(core.invokeAiTool('mood.recommend', { mood: 'focus' }), /disposed/)
})

test('CLI auto-bundles relative SKILL.md paths declared in manifest.provides.aiSkills[].resource', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ceru-cli-ai-skill-'))
  try {
    await mkdir(join(dir, 'src'), { recursive: true })
    await mkdir(join(dir, 'skills', 'curator'), { recursive: true })
    const sdkTypes = fileURLToPath(new URL('../packages/sdk/dist/index.d.ts', import.meta.url))
    await writeFile(
      join(dir, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          target: 'ES2022',
          module: 'ESNext',
          moduleResolution: 'Bundler',
          strict: true,
          skipLibCheck: true,
          paths: {
            '@shiqianjiang/ceru-plugin-sdk': [sdkTypes],
          },
        },
        include: ['src'],
      }),
    )
    await writeFile(
      join(dir, 'skills', 'curator', 'SKILL.md'),
      '---\nname: Curator\n---\nAlways call `curator_pick_tracks` with genre.\n',
    )
    await writeFile(
      join(dir, 'src', 'index.ts'),
      `export default function activate(ctx: any) {
        ctx.aiTools.register('pick', async (input: { genre: string }) => ({ genre: input.genre }))
      }\n`,
    )
    await writeFile(
      join(dir, 'ceru.plugin.json'),
      JSON.stringify(
        {
          manifest: {
            manifestVersion: 3,
            id: 'local.curator-demo',
            name: 'Curator Demo',
            version: '1.0.0',
            engines: { hostApi: '^3.1.0', logicRuntime: 'ceru-js@1' },
            entry: { logic: { module: './src/index.ts' } },
            provides: {
              aiTools: [
                {
                  id: 'pick',
                  name: 'curator_pick_tracks',
                  title: 'Pick Tracks',
                  description: 'Pick tracks by genre',
                  inputSchema: {
                    type: 'object',
                    properties: { genre: { type: 'string' } },
                    required: ['genre'],
                    additionalProperties: false,
                  },
                },
              ],
              aiSkills: [
                {
                  id: 'curator',
                  name: 'Curator Skill',
                  description: 'Genre curation guide',
                  resource: './skills/curator/SKILL.md',
                  triggers: ['策展'],
                  tools: ['pick'],
                },
              ],
            },
          },
        },
        null,
        2,
      ),
    )

    const built = await buildProject(dir)
    const parsed = readArtifact(await readFile(built.path))
    assert.equal(parsed.header.manifest.provides.aiSkills[0].resource, 'skill.curator')
    assert.equal(parsed.resources['skill.curator'].type, 'text')
    assert.match(parsed.resources['skill.curator'].value, /curator_pick_tracks/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
