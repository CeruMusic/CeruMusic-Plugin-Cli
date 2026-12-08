import {
  assertContentPage,
  assertLyricsDocument,
  assertResolveResult,
  type AIToolConfirmationPolicy,
  type AIToolDeclaration,
  type AIToolInputSchema,
  type AIToolRiskLevel,
  type AIToolSchemaNode,
  type ContentEntity,
  type JsonObject,
  type JsonValue,
  type LyricsDocument,
  type OperationContext,
  type PluginContext,
  type PluginManifest,
  type ProviderImplementation,
  type ResourceRef,
  type ResolveResult,
  type LyricConverter,
  type LyricParseRequest,
  type LyricExportRequest,
} from '@shiqianjiang/ceru-plugin-sdk'
import {
  LIMITS,
  readArtifact,
  type Artifact,
  type ArtifactHeader,
  resolveArtifactConfig,
  validateAiToolInputSchema,
} from '@shiqianjiang/ceru-plugin-issuer'

export type RegistrationContext = Pick<
  PluginContext,
  | 'plugin'
  | 'config'
  | 'providers'
  | 'actions'
  | 'aiTools'
  | 'playlistImporters'
  | 'lyricConverters'
  | 'effects'
>
export interface CoreHostAdapter {
  activate(artifact: Artifact, context: RegistrationContext): Promise<void | (() => unknown)>
}

export interface CoreOptions {
  host: CoreHostAdapter
  /** Optional trusted artifact verification is performed by the issuer before Core loads it. */
  maxProviders?: number
  maxActions?: number
  maxAiTools?: number
  maxImporters?: number
  maxAiToolInputBytes?: number
  maxAiToolOutputBytes?: number
}

export interface ProviderRegistration {
  id: string
  implementation: ProviderImplementation
}

export interface ActionRegistration {
  id: string
  handler: (
    input: JsonValue,
    operation: OperationContext,
  ) => Promise<JsonValue | void> | JsonValue | void
}

export interface AIToolRegistration {
  id: string
  handler: (
    input: JsonObject,
    operation: OperationContext,
  ) => Promise<JsonValue | void> | JsonValue | void
}

export interface ResolvedPluginAiTool {
  id: string
  name: string
  title: string
  description: string
  inputSchema: AIToolInputSchema
  action?: string
  risk: AIToolRiskLevel
  confirmation: AIToolConfirmationPolicy
  examples: string[]
}

export interface ResolvedPluginAiSkill {
  id: string
  name: string
  description: string
  content: string
  alwaysActive: boolean
  triggers: string[]
  examples: string[]
  tools: string[]
}

export interface ImporterRegistration {
  id: string
  implementation: {
    getTracks(
      request: { value: string; cursor?: string; limit: number },
      operation: OperationContext,
    ): Promise<{
      items: ContentEntity[]
      nextCursor?: string
      totalEstimate?: number
      name?: string
    }>
  }
}

export interface CoreSnapshot {
  manifest: PluginManifest
  config: JsonObject
  providers: string[]
  actions: string[]
  aiTools: string[]
  aiSkills: string[]
  importers: string[]
  lyricConverters: string[]
}

const UNSAFE_OBJECT_KEYS = new Set(['__proto__', 'prototype', 'constructor'])
const DEFAULT_EMPTY_AI_INPUT_SCHEMA: AIToolInputSchema = Object.freeze({
  type: 'object',
  properties: {},
  additionalProperties: false,
})

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  return Object.prototype.toString.call(value) === '[object Object]'
}

function cloneSafeJson(
  value: unknown,
  path: string,
  seen: WeakSet<object>,
  depth = 0,
): JsonValue {
  if (depth > 32) throw new Error(`${path}: JSON nesting exceeds maximum depth 32`)
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(`${path}: number must be finite`)
    return value
  }
  if (Array.isArray(value)) {
    if (seen.has(value)) throw new Error(`${path}: circular JSON reference is not allowed`)
    seen.add(value)
    try {
      return value.map((item, idx) => cloneSafeJson(item, `${path}[${idx}]`, seen, depth + 1))
    } finally {
      seen.delete(value)
    }
  }
  if (isPlainRecord(value)) {
    if (seen.has(value)) throw new Error(`${path}: circular JSON reference is not allowed`)
    seen.add(value)
    try {
      const out: JsonObject = {}
      for (const key of Object.keys(value)) {
        if (UNSAFE_OBJECT_KEYS.has(key)) {
          throw new Error(`${path}: unsafe property key "${key}" is not allowed`)
        }
        const desc = Object.getOwnPropertyDescriptor(value, key)
        if (!desc || !('value' in desc)) {
          throw new Error(`${path}.${key}: accessor properties are not allowed`)
        }
        if (desc.value === undefined) continue
        out[key] = cloneSafeJson(desc.value, `${path}.${key}`, seen, depth + 1)
      }
      return out
    } finally {
      seen.delete(value)
    }
  }
  throw new Error(`${path}: unsupported non-JSON value (${typeof value})`)
}

function validateSchemaValue(
  schema: AIToolSchemaNode,
  value: JsonValue,
  path: string,
  depth = 0,
): JsonValue {
  if (depth > 12) throw new Error(`Invalid AI tool input at ${path}: schema depth exceeded`)
  if (schema.enum !== undefined) {
    const matched = schema.enum.some((candidate) => Object.is(candidate, value))
    if (!matched) {
      throw new Error(
        `Invalid AI tool input at ${path}: expected one of ${JSON.stringify(schema.enum)}`,
      )
    }
  }
  switch (schema.type) {
    case 'string': {
      if (typeof value !== 'string') {
        throw new Error(`Invalid AI tool input at ${path}: expected string`)
      }
      if (schema.minLength !== undefined && value.length < schema.minLength) {
        throw new Error(
          `Invalid AI tool input at ${path}: string length must be >= ${schema.minLength}`,
        )
      }
      if (schema.maxLength !== undefined && value.length > schema.maxLength) {
        throw new Error(
          `Invalid AI tool input at ${path}: string length must be <= ${schema.maxLength}`,
        )
      }
      return value
    }
    case 'boolean': {
      if (typeof value !== 'boolean') {
        throw new Error(`Invalid AI tool input at ${path}: expected boolean`)
      }
      return value
    }
    case 'number':
    case 'integer': {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new Error(`Invalid AI tool input at ${path}: expected ${schema.type}`)
      }
      if (schema.type === 'integer' && !Number.isSafeInteger(value)) {
        throw new Error(`Invalid AI tool input at ${path}: expected safe integer`)
      }
      if (schema.minimum !== undefined && value < schema.minimum) {
        throw new Error(`Invalid AI tool input at ${path}: must be >= ${schema.minimum}`)
      }
      if (schema.maximum !== undefined && value > schema.maximum) {
        throw new Error(`Invalid AI tool input at ${path}: must be <= ${schema.maximum}`)
      }
      return value
    }
    case 'array': {
      if (!Array.isArray(value)) {
        throw new Error(`Invalid AI tool input at ${path}: expected array`)
      }
      if (schema.minItems !== undefined && value.length < schema.minItems) {
        throw new Error(
          `Invalid AI tool input at ${path}: array length must be >= ${schema.minItems}`,
        )
      }
      if (schema.maxItems !== undefined && value.length > schema.maxItems) {
        throw new Error(
          `Invalid AI tool input at ${path}: array length must be <= ${schema.maxItems}`,
        )
      }
      const itemSchema = schema.items as unknown as AIToolSchemaNode
      return value.map((item, idx) =>
        validateSchemaValue(itemSchema, item, `${path}[${idx}]`, depth + 1),
      )
    }
    case 'object': {
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new Error(`Invalid AI tool input at ${path}: expected object`)
      }
      const record = value as JsonObject
      const props = (schema.properties ?? {}) as unknown as Record<string, AIToolSchemaNode>
      const out: JsonObject = {}
      for (const [propName, propSchema] of Object.entries(props)) {
        if (Object.hasOwn(record, propName)) {
          out[propName] = validateSchemaValue(
            propSchema,
            record[propName],
            `${path}.${propName}`,
            depth + 1,
          )
        } else if (propSchema.default !== undefined) {
          out[propName] = validateSchemaValue(
            propSchema,
            cloneSafeJson(propSchema.default, `${path}.${propName}.default`, new WeakSet()),
            `${path}.${propName}`,
            depth + 1,
          )
        }
      }
      for (const reqKey of schema.required ?? []) {
        if (!Object.hasOwn(out, reqKey)) {
          throw new Error(`Invalid AI tool input at ${path}: missing required field "${reqKey}"`)
        }
      }
      for (const key of Object.keys(record)) {
        if (Object.hasOwn(props, key)) continue
        if (schema.additionalProperties === false) {
          const allowed = Object.keys(props)
          throw new Error(
            `Invalid AI tool input at ${path}: unexpected field "${key}"` +
              (allowed.length ? ` (allowed: ${allowed.join(', ')})` : ' (tool accepts no arguments)'),
          )
        }
        out[key] = record[key]
      }
      return out
    }
  }
}

function normalizeAndValidateAiToolInput(
  schema: AIToolInputSchema | undefined,
  rawInput: unknown,
  maxBytes: number,
): JsonObject {
  const normalizedRaw = rawInput === undefined || rawInput === null ? {} : rawInput
  if (!isPlainRecord(normalizedRaw)) {
    throw new Error('Invalid AI tool input: root arguments must be a JSON object')
  }
  const cloned = cloneSafeJson(normalizedRaw, 'input', new WeakSet()) as JsonObject
  const encodedBytes = Buffer.byteLength(JSON.stringify(cloned), 'utf8')
  if (encodedBytes > maxBytes) {
    throw new Error(`AI tool input exceeds maximum size (${maxBytes} bytes)`)
  }
  if (!schema) return cloned
  validateAiToolInputSchema(schema)
  return validateSchemaValue(
    schema as unknown as AIToolSchemaNode,
    cloned,
    'input',
    0,
  ) as JsonObject
}

function sanitizeAiToolOutput(rawOutput: unknown, maxBytes: number): JsonValue {
  if (rawOutput === undefined || rawOutput === null) return null
  const cloned = cloneSafeJson(rawOutput, 'output', new WeakSet())
  const encoded = JSON.stringify(cloned)
  if (Buffer.byteLength(encoded, 'utf8') > maxBytes) {
    throw new Error(`AI tool output exceeds maximum size (${maxBytes} bytes)`)
  }
  return JSON.parse(encoded) as JsonValue
}

function sanitizeSkillMarkdownContent(rawMarkdown: string): string {
  const normalized = rawMarkdown
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
  const frontmatterMatch = /^---\n[\s\S]*?\n---\n*/.exec(normalized)
  const body = (frontmatterMatch ? normalized.slice(frontmatterMatch[0].length) : normalized).trim()
  if (Buffer.byteLength(body, 'utf8') <= LIMITS.aiSkillResource) return body
  return Buffer.from(body, 'utf8').subarray(0, LIMITS.aiSkillResource).toString('utf8').trim()
}

async function runWithOperationBudget<T>(
  operation: OperationContext,
  label: string,
  work: () => Promise<T> | T,
): Promise<T> {
  operation.signal.throwIfAborted()
  const remaining = operation.deadlineAt - Date.now()
  if (!Number.isFinite(remaining) || remaining <= 0) {
    throw new Error(`${label} timed out before execution`)
  }
  const budgetMs = Math.min(Math.max(1, Math.trunc(remaining)), 305_000)
  let timer: ReturnType<typeof setTimeout> | undefined
  let onAbort: (() => void) | undefined
  try {
    return await Promise.race([
      Promise.resolve().then(work),
      new Promise<never>((_, reject) => {
        onAbort = () => {
          const reason = operation.signal.reason
          reject(
            reason instanceof Error ? reason : new Error(`${label} was cancelled`),
          )
        }
        operation.signal.addEventListener('abort', onAbort, { once: true })
        timer = setTimeout(() => reject(new Error(`${label} timed out`)), budgetMs)
      }),
    ])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
    if (onAbort !== undefined) operation.signal.removeEventListener('abort', onAbort)
  }
}

function methodAt(value: any, path: string): ((...args: any[]) => any) | undefined {
  if (
    !/^(tracks\.(search|resolve|lyrics|artwork|artworkHires|suggest|hotSearch)|playlists\.(search|categories|list|get)|charts\.(list|getTracks)|sharing\.describe)$/.test(
      path,
    )
  )
    throw new Error('Unsupported provider method: ' + path)
  const parts = path.split('.')
  const owner = parts.slice(0, -1).reduce((current, key) => current?.[key], value)
  const method = owner?.[parts.at(-1)!]
  return typeof method === 'function' ? method.bind(owner) : undefined
}

function declaration(
  manifest: PluginManifest,
  group: 'providers' | 'actions' | 'aiTools' | 'importers',
  id: string,
) {
  const values = manifest.provides?.[group] ?? []
  return values.find((item) => item.id === id)
}

function operationOrDefault(operation?: OperationContext): OperationContext {
  if (operation) return operation
  const controller = new AbortController()
  return {
    id: `core-${Date.now()}`,
    deadlineAt: Date.now() + 30_000,
    signal: controller.signal,
  }
}

/**
 * Host-neutral v3 Core. The Core owns protocol dispatch and validation; a Host
 * owns sandbox execution and application services.
 */
export class PluginCore {
  readonly artifact: Artifact
  readonly manifest: PluginManifest
  readonly config: Readonly<JsonObject>
  private readonly options: Required<
    Pick<
      CoreOptions,
      | 'maxProviders'
      | 'maxActions'
      | 'maxAiTools'
      | 'maxImporters'
      | 'maxAiToolInputBytes'
      | 'maxAiToolOutputBytes'
    >
  > &
    Pick<CoreOptions, 'host'>
  private readonly providers = new Map<string, ProviderImplementation>()
  private readonly actions = new Map<string, ActionRegistration['handler']>()
  private readonly aiTools = new Map<string, AIToolRegistration['handler']>()
  private readonly importers = new Map<string, ImporterRegistration['implementation']>()
  private disposers: (() => unknown)[] = []
  private converters = new Map<string, LyricConverter>()
  private disposed = false

  private constructor(artifact: Artifact, options: CoreOptions) {
    this.artifact = artifact
    this.manifest = artifact.header.manifest
    this.config = resolveArtifactConfig(artifact.header)
    this.options = {
      host: options.host,
      maxProviders: options.maxProviders ?? 128,
      maxActions: options.maxActions ?? 256,
      maxAiTools: options.maxAiTools ?? 64,
      maxImporters: options.maxImporters ?? 128,
      maxAiToolInputBytes: options.maxAiToolInputBytes ?? 128 * 1024,
      maxAiToolOutputBytes: options.maxAiToolOutputBytes ?? 512 * 1024,
    }
  }

  static async load(
    input: Uint8Array | ArrayBuffer | string,
    options: CoreOptions,
  ): Promise<PluginCore> {
    const bytes =
      typeof input === 'string'
        ? new TextEncoder().encode(input)
        : input instanceof ArrayBuffer
          ? new Uint8Array(input)
          : input
    const artifact = readArtifact(bytes)
    const core = new PluginCore(artifact, options)
    try {
      const dispose = await options.host.activate(artifact, core.context())
      if (typeof dispose === 'function') core.disposers.push(dispose)
    } catch (error) {
      await core.dispose()
      throw error
    }
    return core
  }

  context(): RegistrationContext {
    return {
      plugin: { id: this.manifest.id, version: this.manifest.version, manifest: this.manifest },
      config: { get: async <T = JsonObject>() => this.config as Readonly<T> },
      providers: {
        register: (id: string, implementation: ProviderImplementation) =>
          this.registerProvider(id, implementation),
      },
      actions: {
        register: (id, handler) => this.registerAction(id, handler),
      },
      aiTools: {
        register: (id, handler) => this.registerAiTool(id, handler),
      },
      playlistImporters: {
        register: (id: string, implementation: ImporterRegistration['implementation']) =>
          this.registerImporter(id, implementation),
      },
      lyricConverters: {
        register: (id: string, implementation: LyricConverter) => {
          if (!this.manifest.provides?.lyricConverters?.some((item) => item.id === id))
            throw new Error('Undeclared lyric converter')
          this.converters.set(id, implementation)
          return () => {
            this.converters.delete(id)
          }
        },
      },
      effects: {
        add: (dispose: () => unknown) => {
          this.disposers.push(dispose)
        },
      },
    }
  }

  private assertActive(): void {
    if (this.disposed) throw new Error('PluginCore is disposed')
  }

  private registerProvider(id: string, implementation: ProviderImplementation): () => void {
    this.assertActive()
    if (!declaration(this.manifest, 'providers', id))
      throw new Error(`Provider ${id} is not declared in manifest`)
    if (!this.providers.has(id) && this.providers.size >= this.options.maxProviders)
      throw new Error('Provider limit exceeded')
    this.providers.set(id, implementation)
    return () => this.providers.delete(id)
  }

  private registerAction<TInput extends JsonValue>(
    id: string,
    handler: (
      input: TInput,
      operation: OperationContext,
    ) => ReturnType<ActionRegistration['handler']>,
  ): () => void {
    this.assertActive()
    if (typeof handler !== 'function') throw new Error(`Action ${id} handler must be a function`)
    if (!declaration(this.manifest, 'actions', id))
      throw new Error(`Action ${id} is not declared in manifest`)
    if (!this.actions.has(id) && this.actions.size >= this.options.maxActions)
      throw new Error('Action limit exceeded')
    const wrapped: ActionRegistration['handler'] = (input, operation) =>
      handler(input as TInput, operation)
    this.actions.set(id, wrapped)
    return () => {
      if (this.actions.get(id) === wrapped) this.actions.delete(id)
    }
  }

  private registerAiTool<TInput extends JsonObject>(
    id: string,
    handler: (
      input: TInput,
      operation: OperationContext,
    ) => ReturnType<AIToolRegistration['handler']>,
  ): () => void {
    this.assertActive()
    if (typeof handler !== 'function') throw new Error(`AI tool ${id} handler must be a function`)
    if (!declaration(this.manifest, 'aiTools', id))
      throw new Error(`AI tool ${id} is not declared in manifest`)
    if (!this.aiTools.has(id) && this.aiTools.size >= this.options.maxAiTools)
      throw new Error('AI tool limit exceeded')
    const wrapped: AIToolRegistration['handler'] = (input, operation) =>
      handler(input as TInput, operation)
    this.aiTools.set(id, wrapped)
    return () => {
      if (this.aiTools.get(id) === wrapped) this.aiTools.delete(id)
    }
  }

  private registerImporter(
    id: string,
    implementation: ImporterRegistration['implementation'],
  ): () => void {
    this.assertActive()
    if (!declaration(this.manifest, 'importers', id))
      throw new Error(`Playlist importer ${id} is not declared in manifest`)
    if (!this.importers.has(id) && this.importers.size >= this.options.maxImporters)
      throw new Error('Importer limit exceeded')
    this.importers.set(id, implementation)
    return () => this.importers.delete(id)
  }

  async invokeProvider(
    providerId: string,
    method: string,
    args: any[] = [],
    operation?: OperationContext,
  ): Promise<any> {
    const arities: Record<string, number> = {
      'tracks.search': 1,
      'tracks.resolve': 2,
      'tracks.lyrics': 1,
      'tracks.artwork': 1,
      // 高清封面协议（可选）：resource + request（+ operation 由 invokeProvider 追加）
      'tracks.artworkHires': 2,
      'tracks.suggest': 1,
      'tracks.hotSearch': 0,
      'playlists.search': 1,
      'playlists.categories': 0,
      'playlists.list': 2,
      'playlists.get': 2,
      'charts.list': 0,
      'charts.getTracks': 2,
      'sharing.describe': 2,
    }
    const arity = arities[method]
    if (arity === undefined || !Array.isArray(args) || args.length > arity)
      throw new Error(`Invalid ${method} arguments: expected ${arity ?? 'a supported method'}`)
    const input = [...args]
    while (input.length < arity) input.push(undefined)
    const provider = this.providers.get(providerId)
    if (!provider) throw new Error(`Provider ${providerId} is not registered`)
    const fn = methodAt(provider, method)
    if (!fn) throw new Error(`Provider ${providerId} does not implement ${method}`)
    const op = operationOrDefault(operation)
    op.signal.throwIfAborted()
    const result = await fn(...input, op)
    op.signal.throwIfAborted()
    if (method === 'tracks.resolve') assertResolveResult(result)
    else if (method === 'tracks.lyrics') assertLyricsDocument(result)
    else if (
      [
        'tracks.search',
        'playlists.search',
        'playlists.categories',
        'playlists.list',
        'playlists.get',
        'charts.list',
        'charts.getTracks',
      ].includes(method)
    )
      assertContentPage(result)
    return result
  }

  async invokeAction(
    id: string,
    input: JsonValue = {},
    operation?: OperationContext,
  ): Promise<JsonValue | void> {
    this.assertActive()
    const handler = this.actions.get(id)
    if (!handler) throw new Error(`Action ${id} is not registered`)
    const result = await handler(input, operationOrDefault(operation))
    return result === undefined ? undefined : (JSON.parse(JSON.stringify(result)) as JsonValue)
  }

  private resolveAiToolDeclaration(idOrName: string): AIToolDeclaration {
    const tools = this.manifest.provides?.aiTools ?? []
    const found =
      tools.find((item) => item.id === idOrName) ?? tools.find((item) => item.name === idOrName)
    if (!found) throw new Error(`AI tool ${idOrName} is not declared in manifest`)
    return found
  }

  private resolveAiToolHandler(
    decl: AIToolDeclaration,
  ): ((input: JsonObject, operation: OperationContext) => Promise<JsonValue | void> | JsonValue | void) | undefined {
    const dedicated = this.aiTools.get(decl.id)
    if (dedicated) return dedicated
    if (decl.action) {
      const actionHandler = this.actions.get(decl.action)
      if (actionHandler) return (input, op) => actionHandler(input, op)
    }
    return undefined
  }

  async invokeAiTool(
    idOrName: string,
    input: unknown = {},
    operation?: OperationContext,
  ): Promise<JsonValue> {
    this.assertActive()
    const decl = this.resolveAiToolDeclaration(idOrName)
    const handler = this.resolveAiToolHandler(decl)
    if (!handler) throw new Error(`AI tool ${decl.id} is not registered`)
    const normalizedInput = normalizeAndValidateAiToolInput(
      decl.inputSchema,
      input,
      this.options.maxAiToolInputBytes,
    )
    const op = operationOrDefault(operation)
    const rawResult = await runWithOperationBudget(op, `AI tool ${decl.name}`, () =>
      handler(normalizedInput, op),
    )
    op.signal.throwIfAborted()
    return sanitizeAiToolOutput(rawResult, this.options.maxAiToolOutputBytes)
  }

  listAiTools(): ResolvedPluginAiTool[] {
    if (this.disposed) return []
    const resolved: ResolvedPluginAiTool[] = []
    for (const decl of this.manifest.provides?.aiTools ?? []) {
      if (!this.resolveAiToolHandler(decl)) continue
      const risk: AIToolRiskLevel = decl.risk ?? 'mutate'
      const confirmation: AIToolConfirmationPolicy =
        risk === 'destructive' ? 'confirm' : (decl.confirmation ?? 'auto')
      const inputSchema: AIToolInputSchema = decl.inputSchema
        ? (cloneSafeJson(decl.inputSchema, `aiTools.${decl.id}.inputSchema`, new WeakSet()) as unknown as AIToolInputSchema)
        : {
            type: DEFAULT_EMPTY_AI_INPUT_SCHEMA.type,
            properties: {},
            additionalProperties: false,
          }
      resolved.push({
        id: decl.id,
        name: decl.name,
        title: decl.title,
        description: decl.description,
        inputSchema,
        ...(decl.action ? { action: decl.action } : {}),
        risk,
        confirmation,
        examples: [...(decl.examples ?? [])],
      })
    }
    return resolved
  }

  readAiSkills(): ResolvedPluginAiSkill[] {
    if (this.disposed) return []
    const toolNameLookup = new Map<string, string>()
    for (const tool of this.manifest.provides?.aiTools ?? []) {
      toolNameLookup.set(tool.id, tool.name)
      toolNameLookup.set(tool.name, tool.name)
    }
    const skills: ResolvedPluginAiSkill[] = []
    for (const decl of this.manifest.provides?.aiSkills ?? []) {
      let rawContent: string | undefined
      if (typeof decl.instructions === 'string' && decl.instructions.trim().length > 0) {
        rawContent = decl.instructions
      } else if (decl.resource) {
        const res = this.artifact.resources[decl.resource]
        if (res?.type === 'text') rawContent = res.value
      }
      if (!rawContent) continue
      const content = sanitizeSkillMarkdownContent(rawContent)
      if (!content) continue
      const mappedTools = [
        ...new Set((decl.tools ?? []).map((ref) => toolNameLookup.get(ref) ?? ref)),
      ]
      skills.push({
        id: decl.id,
        name: decl.name,
        description: decl.description,
        content,
        alwaysActive: decl.alwaysActive === true,
        triggers: [...(decl.triggers ?? [])],
        examples: [...(decl.examples ?? [])],
        tools: mappedTools,
      })
    }
    return skills
  }

  async importPlaylist(
    id: string,
    value: string,
    cursor?: string,
    limit = 100,
    operation?: OperationContext,
  ): Promise<any> {
    const importer = this.importers.get(id)
    if (!importer) throw new Error(`Playlist importer ${id} is not registered`)
    const result = await importer.getTracks({ value, cursor, limit }, operationOrDefault(operation))
    assertContentPage(result)
    if (result.items.some((item) => item.ref.kind !== 'track'))
      throw new Error('Importers must return tracks')
    return result
  }

  async dispose(): Promise<void> {
    if (this.disposed) return
    this.disposed = true
    await Promise.allSettled(
      this.disposers
        .splice(0)
        .reverse()
        .map((dispose) => Promise.resolve().then(dispose)),
    )
    this.providers.clear()
    this.actions.clear()
    this.aiTools.clear()
    this.importers.clear()
    this.converters.clear()
  }

  async convertLyrics(
    id: string,
    method: 'parse' | 'export',
    request: LyricParseRequest | LyricExportRequest,
    operation?: OperationContext,
  ): Promise<any> {
    const converter = this.converters.get(id)
    if (!converter || !['parse', 'export'].includes(method))
      throw new Error('Lyric converter unavailable')
    if (method === 'export') assertLyricsDocument((request as LyricExportRequest).document)
    else if (
      typeof (request as LyricParseRequest).text !== 'string' ||
      (request as LyricParseRequest).text.length > 2 * 1024 * 1024
    )
      throw new Error('Invalid lyric input')
    const result = await (converter[method] as Function)(request, operationOrDefault(operation))
    if (method === 'parse') assertLyricsDocument(result)
    else if (
      !result ||
      !['lrc', 'enhanced-lrc', 'yrc'].includes(result.format) ||
      result.format !== (request as LyricExportRequest).format ||
      typeof result.text !== 'string' ||
      result.text.length > 2 * 1024 * 1024 ||
      result.extension !== (result.format === 'enhanced-lrc' ? 'lrc' : result.format)
    )
      throw new Error('Invalid exported lyric text')
    return result
  }

  snapshot(): CoreSnapshot {
    return {
      manifest: this.manifest,
      config: this.config,
      providers: [...this.providers.keys()],
      actions: [...this.actions.keys()],
      aiTools: this.listAiTools().map((tool) => tool.id),
      aiSkills: this.readAiSkills().map((skill) => skill.id),
      importers: [...this.importers.keys()],
      lyricConverters: [...this.converters.keys()],
    }
  }
}

export function readPluginArtifact(input: Uint8Array | ArrayBuffer | string): {
  header: ArtifactHeader
  artifact: Artifact
} {
  const bytes =
    typeof input === 'string'
      ? new TextEncoder().encode(input)
      : input instanceof ArrayBuffer
        ? new Uint8Array(input)
        : input
  const artifact = readArtifact(bytes)
  return { header: artifact.header, artifact }
}
