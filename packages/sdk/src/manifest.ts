import type { HostIconName, PermissionName } from './catalog.js'
import type { LyricInputFormat } from './lyrics.js'
import type { MenuContribution } from './services.js'

export type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | { [key: string]: JsonValue }
export type JsonObject = { [key: string]: JsonValue }
export type MaybePromise<T> = T | Promise<T>
export type Disposable = () => MaybePromise<void>
export type IconRef = { kind: 'host'; name: HostIconName } | { kind: 'asset'; resource: string }
export interface PermissionDeclaration {
  key: string
  name: PermissionName
  scope?: JsonObject
  reason: string
  optional?: boolean
  requiredFor?: string[]
}
export interface ProviderDeclaration {
  when?: EntryVisibilityRule
  beforeSelect?: string
  id: string
  name: string
  protocols: string[]
  /** Ordered from lowest to highest; names have no intrinsic rank. */
  qualities?: string[]
  icon?: IconRef
  connectionMode?: 'none' | 'single' | 'multiple'
}
export type UISlotName =
  | 'host.resident'
  | 'home.header'
  | 'home.content.before'
  | 'home.content.after'
  | 'search.source-selector.after'
  | 'playlist.header.actions'
  | 'playlist.item.actions'
  | 'player.actions'
  | 'settings.sections'
export interface StyleContribution {
  id: string
  resource: string
  scope: 'surface' | 'slot' | 'application'
  slots?: UISlotName[]
  order?: number
}
export interface GuestPolicy {
  maxDepth: 1
  allowedCapabilities: string[]
  networkScopeMode: 'per-guest-user-approved'
  allowNativeCode: false
  allowRemoteCodeExecution: false
}

export interface PluginManifestV3 {
  manifestVersion: 3
  id: string
  name: string
  version: string
  description?: string
  author?: string
  publisher?: string
  license?: string
  homepage?: string
  config?: JsonObject
  engines: {
    hostApi: string
    logicRuntime: string
    /** Optional SemVer range of required CeruMusic desktop version (e.g. ">=2.7.0"). */
    ceruMusic?: string
    libraries?: Partial<Record<'vue' | 'react' | 'react-dom', string>>
  }

  entry: {
    logic?: { module: string; activation?: string[] }
    share?: {
      module: string
      configKeys?: string[]
      guestAdapterId?: string
      guestGlobals?: string[]
    }
    views?: ViewDeclaration[]

    server?: { module: string; runtime: 'sandbox' | 'node'; port?: number; lan?: boolean }

    native?: { name: string; platforms: Record<string, string> }[]
  }

  provides?: {
    providers?: ProviderDeclaration[]
    importers?: ImporterDeclaration[]
    lyricConverters?: LyricConverterDeclaration[]
    accounts?: AccountDeclaration[]
    guestAdapters?: GuestAdapterDeclaration[]
    services?: ServiceDeclaration[]
    actions?: ActionDeclaration[]
    /** Named, typed tools exposed directly to the Host AI Agent. */
    aiTools?: AIToolDeclaration[]
    /** Domain skills (SOP Markdown + triggers + tool hints) contributed to the Host AI Agent. */
    aiSkills?: AISkillDeclaration[]
  }

  uses?: {
    permissions?: PermissionDeclaration[]
    plugins?: PluginDependency[]
  }

  ui?: {
    pages?: PageDeclaration[]
    homeSections?: HomeSectionDeclaration[]
    slots?: SlotDeclaration[]
    menus?: MenuContribution[]
    styles?: StyleContribution[]

    regions?: RegionDeclaration[]
    skins?: SkinDeclaration[]
  }

  guestPolicy?: GuestPolicy
  dataSchemas?: { config: number; state: number }
}

export interface ViewDeclaration {
  id: string
  kind: 'component' | 'web' | 'native'

  module: string
  title?: string
  presentation?: {
    kind: 'drawer' | 'modal'
    placement?: 'left' | 'right' | 'top' | 'bottom'
    size?: number
  }
  lifecycle?: { openAction?: string; closeAction?: string }
}

export interface ActionDeclaration {
  id: string
  title: string
  description?: string

  view?: string
}

export type AIToolRiskLevel = 'read' | 'mutate' | 'destructive'

export type AIToolConfirmationPolicy = 'auto' | 'confirm'

export type AIToolPrimitiveType = 'string' | 'number' | 'integer' | 'boolean'

export interface AIToolSchemaNode {
  type: AIToolPrimitiveType | 'object' | 'array'
  description?: string
  /** Nested object property schemas (validated recursively up to depth 8 by Issuer and PluginCore). */
  properties?: Record<string, JsonObject>
  required?: string[]
  additionalProperties?: boolean
  /** Array item schema (validated recursively up to depth 8 by Issuer and PluginCore). */
  items?: JsonObject
  enum?: (string | number | boolean)[]
  default?: JsonValue
  minLength?: number
  maxLength?: number
  minimum?: number
  maximum?: number
  minItems?: number
  maxItems?: number
}

export interface AIToolInputSchema {
  type: 'object'
  description?: string
  properties?: Record<string, AIToolSchemaNode>
  required?: string[]
  additionalProperties?: boolean
}

export interface AIToolDeclaration {
  /** Plugin-local unique capability identifier (`^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$`). */
  id: string
  /**
   * Explicit LLM tool name in lowercase `snake_case` (`^[a-z][a-z0-9_]{1,63}$`, no `__`).
   * Example: `"netease_daily_recommend"` or `"navidrome_sync_library"`.
   */
  name: string
  /** Short human-readable title shown in Agent tool cards and confirmation dialogs. */
  title: string
  /** Semantic guidance for the AI Agent: what this tool does, parameters, and when to invoke it. */
  description: string
  /** Strict JSON Schema object describing tool arguments; validated by PluginCore before execution. */
  inputSchema?: AIToolInputSchema
  /**
   * Optional `provides.actions` ID to delegate execution to when no dedicated
   * `ctx.aiTools.register(id, ...)` handler is registered.
   */
  action?: string
  /** Risk classification used by the Host approval guard. Defaults to `'mutate'`. */
  risk?: AIToolRiskLevel
  /** Default user-confirmation requirement. `'destructive'` tools always require `'confirm'`. */
  confirmation?: AIToolConfirmationPolicy
  /** Natural-language user prompt examples illustrating when to call this tool. */
  examples?: string[]
}

export interface AISkillDeclaration {
  /** Plugin-local unique skill identifier (`^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$`). */
  id: string
  /** Human-readable skill display name. */
  name: string
  /** Concise trigger summary telling the AI Agent when this skill applies. */
  description: string
  /**
   * Bundled `text` resource ID (or relative `.md` path in `ceru.plugin.json`, e.g.
   * `"./skills/curator/SKILL.md"`) containing the full Markdown skill instructions.
   * Mutually exclusive with `instructions`.
   */
  resource?: string
  /**
   * Inline Markdown SOP instructions for lightweight skills without a separate `.md` file.
   * Mutually exclusive with `resource`.
   */
  instructions?: string
  /** Whether to inject this skill on every turn instead of matching by triggers / on-demand activation. */
  alwaysActive?: boolean
  /** Trigger keywords or phrases for automatic contextual activation. */
  triggers?: string[]
  /** Suggested starter prompts exposed in the Agent Skills UI. */
  examples?: string[]
  /** Associated `provides.aiTools` IDs or tool `name`s used by this skill. */
  tools?: string[]
}

export interface ImporterDeclaration {
  id: string
  title: string
  providerId?: string
  examples?: { label: string; value: string }[]
  instructions?: string[]
  description?: string
  placeholder?: string
}

export interface LyricConverterDeclaration {
  id: string
  title: string
  formats: LyricInputFormat[]
}

export interface AccountDeclaration {
  id: string
  title: string
  icon?: IconRef

  multiple?: boolean
  loginMethods: ('qrcode' | 'browser' | 'form' | 'oauth')[]

  capabilities?: ('profile' | 'likes' | 'playlists' | 'history' | 'recommend')[]

  providers?: string[]

  view?: string
}

export interface GuestAdapterDeclaration {
  id: string
  title?: string
  extensions?: string[]
  format: string
  badge?: { label: string; backgroundColor: string; textColor: string }
  compatibilityProfile: string
  executionProfile?: 'node-vm' | 'renderer'
  pluginActions?: string[]
  bootstrap: string
  runtime: string
  projectableProtocols: string[]
}

export interface ServiceDeclaration {
  id: string
  version: string
  methods: string[]
  description?: string
}

export interface PluginDependency {
  pluginId: string
  service: string
  version: string
  optional?: boolean
}

export interface EntryVisibilityRule {
  loggedIn?: boolean
  selectedSource?: string
  predicate?: string
  combine?: 'all' | 'any'
}

export type EntryVisibilityDecision = boolean | 'force-show' | 'force-hide'
export type ProviderEntryDecision = EntryVisibilityDecision | { state: 'disabled'; reason?: string }
export interface ProviderEntryContext extends SourceSelection { providerId: string }
export type ProviderSelectionDecision = boolean | {
  login: { accountId: string; method?: AccountDeclaration['loginMethods'][number]; connectionId?: string }
}

export interface SourceSelection {
  selectedSource: string | null
  selectedProvider: string | null
}

export interface EntryVisibilityContext extends SourceSelection {
  pageId: string
}

export interface PageDeclaration {
  id: string
  title: string
  mount: 'sidebar' | 'settings' | 'home-tab' | 'playlist-section'
  view: string
  icon?: IconRef

  group?: 'discover' | 'library' | 'tools'
  order?: number
  when?: EntryVisibilityRule
}

export interface HomeSectionDeclaration {
  id: string
  title: string
  kind: 'playlists' | 'charts'
  providerIds?: string[]
  icon?: IconRef
  order?: number
}

export interface SlotDeclaration {
  id: string
  slot: UISlotName
  mode: 'append' | 'prepend' | 'wrap' | 'replace'
  view: string
  order?: number
  when?: { loggedIn?: boolean; route?: string }
}

export interface RegionDeclaration {
  region: string
  view: string
}

export interface SkinDeclaration {
  id: string
  title: string
  preview?: IconRef

  regions: string[]

  settings?: JsonObject
}

export type PluginManifest = PluginManifestV3
