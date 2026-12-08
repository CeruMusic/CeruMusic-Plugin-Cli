import type { Disposable, JsonObject, JsonValue, IconRef } from './manifest.js'
import type {
  ContentEntity,
  MusicFault,
  OperationContext,
  Page,
  ResourceRef,
  AssetHandle,
} from './index.js'
import type { LibraryPlaylist, PlaylistReference } from './library.js'
import type { LyricsDocument } from './music.js'
import type { PermissionGroup } from './permissions.js'
import type { HostNavigationRequest } from './navigation.js'
import type { OperationInputs, ShareOperationResult } from './hooks.js'
import type { PermissionName } from './catalog.js'

export type CallableOperation = 'track.like'|'player.play'|'player.next'|'player.pause'|'player.resume'|'player.previous'|'player.seek'|'player.setVolume'|'player.setMode'|'queue.add'|'queue.remove'|'queue.clear'|'download.create'|'share.create'|'notification.show'|'link.open'|'window.close'|'playlist.create'|'playlist.delete'|'playlist.addTracks'|'playlist.removeTracks'|'playlist.import'|'playlist.export'
export type OperationToolResult<Name extends CallableOperation> = Name extends 'share.create' ? ShareOperationResult | null : null
export interface OperationTool {
  name:CallableOperation
  description:string
  inputSchema:JsonObject
  outputSchema:JsonObject
  /** null means the operation needs no additional grant (for example an in-app toast). */
  permission:PermissionName|null
}

/** Supplied by Host actions/events. Never construct trusted intents from plugin JSON. */
export interface ServiceCall {
  operation: OperationContext
  permissionKey: string
}
export interface ServiceAvailability {
  service: string
  version: string
  available: boolean
  /** When present, only these methods are connected by the Host. */
  methods?: string[]
  reason?: 'host-not-connected' | 'unsupported' | 'not-logged-in' | 'disabled'
  permissionGroups: PermissionGroup[]
}
export interface AccountProfile {
  id: string
  displayName: string
  avatar?: AssetHandle
  /** Stable plugin-scoped identity; no email, phone, tokens or auth provider subject by default. */
  identityScope: 'plugin'
}
export interface AccountSession {
  loggedIn: boolean
  profile: AccountProfile | null
}
export interface PlayerState {
  status: 'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'error'
  track: ContentEntity | null
  /** Whether the current playing track is in the user's favorites ("我的喜欢") playlist (`false` when idle or unliked). */
  liked?: boolean
  positionMs: number
  durationMs: number
  volume: number
  muted: boolean
  repeat: 'off' | 'one' | 'all'
  shuffle: boolean
}

/**
 * Lightweight descriptor for looking up whether a local playlist song, local music file,
 * or online platform track is already liked in "我的喜欢".
 */
export interface FavoriteTrackLookup {
  /** Provider / platform ID, e.g. `'wy'`, `'tx'`, `'kg'`, `'kw'`, `'mg'`, or `'local'`. */
  providerId?: string
  /** Alias for `providerId` matching app playlist `source` (e.g. `'local'`, `'wy'`). */
  source?: string
  /** Track identifier (`ref.id` / `songmid`). */
  id: string
}

export type FavoriteTrackTarget = ResourceRef | ContentEntity | FavoriteTrackLookup

export interface CurrentFavoriteState {
  /** Currently loaded/playing track, or `null` when the player is idle. */
  track: ContentEntity | null
  /** Whether the current track is in the user's "我的喜欢" favorites playlist. */
  liked: boolean
  /** Local playlist ID of "我的喜欢", or `null` if not created yet. */
  playlistId: string | null
}

export interface FavoritesChangedEvent {
  /** Public track reference whose favorite state changed (omitted for Private/bulk updates). */
  track: ResourceRef | null
  /** New favorite state (`true` when liked, `false` when unliked). */
  liked: boolean
  /** Local playlist ID of "我的喜欢", or `null` if unavailable. */
  playlistId: string | null
}
export interface QueueState {
  items: ContentEntity[]
  currentIndex: number
  revision: string
}
export interface DownloadTask {
  id: string
  track: ContentEntity
  status: 'queued' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled'
  receivedBytes: number
  totalBytes?: number
  error?: MusicFault
}
export interface FileHandle {
  kind: 'file'
  id: string
  name: string
  size?: number
  mime?: string
}
export interface DirectoryHandle {
  kind: 'directory'
  id: string
  name: string
}
export interface AudioDevice {
  id: string
  name: string
  kind: 'local' | 'dlna'
  available: boolean
  selected?: boolean
}
export interface ShareDescriptor {
  version: 1
  track: ResourceRef
  title: string
  artists: string[]
  canonicalUrl?: string
  /** Public resolver identity; never executable plugin code, master keys or auth tokens. */
  resolver?: { id: string; resourceId: string }
}
export interface RoomState {
  joined: boolean
  id?: string
  title?: string
  role?: 'owner' | 'member'
  members?: number
}
export interface AppInfo {
  name: string
  version: string
  platform: 'win32' | 'darwin' | 'linux'
  locale: string
  theme: 'light' | 'dark'
  hostApi: string
}

export type HostAiReadinessState =
  | 'ready'
  | 'disabled'
  | 'missing_api_key'
  | 'missing_base_url'
  | 'missing_model'

export type HostAiProtocol =
  | 'deepseek'
  | 'openai'
  | 'anthropic'
  | 'google'
  | 'openai-compatible'

export type HostAiDeployment = 'cloud' | 'local' | 'custom'
export type HostAiBillingMode = 'metered_api' | 'free_local' | 'custom_endpoint'

export interface HostAiStatus {
  /** `true` only when Host AI is enabled and all required credentials/endpoints/model are ready (`state === 'ready'`). */
  configured: boolean
  /** Whether the user has enabled Host AI service in settings. */
  enabled: boolean
  /** Exact readiness diagnostic so plugins know whether AI is disabled, missing an API key, missing Base URL, missing model, or ready. */
  state: HostAiReadinessState
  /** Human-readable diagnostic explanation when `state !== 'ready'` (e.g. `'尚未填写 DeepSeek 的 API Key'`). */
  reason?: string
  /** Active provider ID in Host AI settings (e.g. `'deepseek'`, `'openai'`, `'anthropic'`, `'google'`, `'siliconflow'`, `'openrouter'`, `'ollama'`, `'custom'`). */
  provider: string
  /** Human-readable provider display name (e.g. `'DeepSeek'`, `'OpenAI'`, `'本地模型 (Ollama / LM Studio)'`). */
  providerLabel: string
  /** Underlying wire protocol family used by the Host AI provider. */
  protocol: HostAiProtocol
  /** Deployment category (`'cloud'` commercial API, `'local'` local inference such as Ollama, or `'custom'` user endpoint). */
  deployment: HostAiDeployment
  /** Cost characteristic (`'metered_api'` billed cloud API, `'free_local'` local model, or `'custom_endpoint'`). */
  billingMode: HostAiBillingMode
  /** Whether the selected provider requires an API key. */
  requiresApiKey: boolean
  /** Boolean flag indicating whether an API key is filled in (never exposes the key string). */
  hasApiKey: boolean
  /** Boolean flag indicating whether a Base URL is configured. */
  hasBaseUrl: boolean
  /** Active model identifier (e.g. `'deepseek-chat'`, `'gpt-4o-mini'`, `'qwen2.5:14b'`). */
  model: string
  /** Supported Host AI features on the current desktop build. */
  capabilities: {
    streaming: boolean
    jsonOutput: boolean
    multiTurn: boolean
    copilot: boolean
  }
}

export interface AiOptionChoice {
  label: string
  value: string
  description?: string
}

export interface AiQuestionField {
  /** Unique question identifier used as key in returned `answers`. */
  id: string
  /** Question prompt shown to the user. */
  question: string
  /** Selectable options (`1..12` items; strings or `{ label, value, description? }`). */
  options: (string | AiOptionChoice)[]
  /** Allow selecting multiple options (`string[]` in `answers[id]`). Default `false`. */
  multiple?: boolean
  /** Allow typing a custom free-text answer in addition to preset options. Default `true`. */
  allowCustom?: boolean
  /** Custom input placeholder when `allowCustom !== false`. */
  placeholder?: string
}

export interface AiPromptInputRequest {
  /** Header title of the prompt input widget (default `'输入 AI 指令'`). */
  title?: string
  /** Optional helper subtitle shown above the input box. */
  description?: string
  /** Input placeholder text. */
  placeholder?: string
  /** Optional initial draft value. */
  initialValue?: string
  /** Optional quick inspiration chips (`0..8` strings) user can click to fill/edit. */
  suggestions?: string[]
  /** Submit button label (default `'发送'`). */
  submitText?: string
}

export interface AiPromptInputResult {
  submitted: boolean
  prompt: string
}

export interface AiAskQuestionsRequest {
  /** Questionnaire card title (default `'请确认你的偏好'`). */
  title?: string
  /** Optional introductory subtitle. */
  description?: string
  /** `1..6` structured single-select / multi-select / custom-answer questions. */
  questions: AiQuestionField[]
  /** Submit button label (default `'确定'`). */
  submitText?: string
  /** Show a skip button allowing the user to proceed with defaults (default `true`). */
  allowSkip?: boolean
}

export interface AiAskQuestionsResult {
  action: 'submit' | 'skip' | 'cancelled'
  answers: Record<string, string | string[]>
}

export interface AiPickOptionRequest {
  /** Option picker card title. */
  title: string
  /** Optional subtitle / explanation. */
  description?: string
  /** `2..12` options for the user to choose from. */
  options: (string | AiOptionChoice)[]
}

export interface AiPickOptionResult {
  selected: boolean
  value: string | null
}

export interface AiChatMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface AiGenerateRequest {
  prompt: string
  /** Optional custom system instruction for this plugin task (does not alter the Host Copilot persona or chat history). */
  system?: string
  /** Optional sampling temperature (`0..2`). Defaults to the user's Host AI temperature. */
  temperature?: number
  /** Optional character limit on returned `text` (`1..50000`, default `20000`). */
  maxOutputChars?: number
  /** Optional output token budget (`1..16384`). */
  maxOutputTokens?: number
}

export interface AiChatRequest {
  /** Optional custom system instruction for this multi-turn conversation. */
  system?: string
  /** Ordered conversation turns (`1..64` messages, total content <= 60000 chars). */
  messages: AiChatMessage[]
  temperature?: number
  maxOutputChars?: number
  maxOutputTokens?: number
}

export interface AiGenerateJsonRequest {
  prompt: string
  /** Optional custom system instruction guiding structured extraction or generation. */
  system?: string
  /** Optional declarative JSON schema (`AIToolSchemaNode` or JSON Schema subset) validated before returning `data`. */
  schema?: import('./manifest.js').AIToolSchemaNode | JsonObject
  temperature?: number
  maxOutputTokens?: number
}

export interface AiGenerateJsonResult<T extends JsonValue = JsonValue> {
  /** Parsed (and schema-validated when `schema` is provided) JSON output. */
  data: T
  /** Raw text returned by the language model before JSON extraction. */
  rawText: string
  /** Active model identifier used for generation. */
  model: string
}

export interface AiOpenCopilotRequest {
  /** Optional prompt to prefill into the Host Copilot input box or submit immediately when `autoSend` is `true`. */
  prompt?: string
  /** When `true` and Host AI is configured, immediately submits `prompt` in the Copilot drawer (default `false`). */
  autoSend?: boolean
  /** When `true`, starts a fresh Copilot conversation session before prefilling or sending `prompt`. */
  newSession?: boolean
  /** Optional title for the new session when `newSession` is `true`. */
  sessionTitle?: string
  /** Target tab in the Host Copilot UI (`'chat' | 'skills' | 'tools' | 'settings'`, default `'chat'`). */
  tab?: 'chat' | 'skills' | 'tools' | 'settings'
  /** Open the expanded Studio layout (`true`) or side drawer (`false`). */
  studio?: boolean
}

export interface AiOpenCopilotResult {
  opened: boolean
  configured: boolean
  sent: boolean
}

export interface AiAskDialogRequest {
  /** Dialog header title shown to the user (default `'AI 智能助手'`). */
  title?: string
  /** Optional subtitle / context hint displayed under the dialog header. */
  description?: string
  /** Prompt sent to the Host AI model with live streaming Markdown preview. */
  prompt: string
  /** Optional custom system instruction for this task. */
  system?: string
  temperature?: number
  maxOutputChars?: number
  /** Confirm button label (default `'采纳结果'`). */
  confirmText?: string
  /** Allow the user to edit the generated text before clicking confirm (default `false`). */
  editable?: boolean
}

export interface AiAskDialogResult {
  /** `true` when the user confirmed the dialog; `false` when cancelled or dismissed. */
  accepted: boolean
  /** Final AI text (or user-edited text when `editable: true` and `accepted: true`). */
  text: string
  /** Active model identifier used for generation (empty string if cancelled before generation). */
  model: string
}

export interface ListeningTrack {
  title: string
  artist: string
  source: string
}

export interface HostServiceEvents {
  'entries.selectionChanged': import('./manifest.js').SourceSelection
  'player.progress': { positionMs: number; durationMs: number }
  'track.started': { track: ListeningTrack }
  'track.finished': { track: ListeningTrack; playedMs: number; completed: boolean }
  'route.changed': { from: string | null; to: string | null }
  'account.changed': AccountSession & { accountId?: string; connectionId?: string | null }
  'account.expired': { accountId: string; connectionId: string }
  'library.changed': {
    target: PlaylistReference
    reason: 'created' | 'updated' | 'deleted' | 'synced'
  }
  'favorites.changed': FavoritesChangedEvent
  'player.changed': PlayerState
  'queue.changed': QueueState
  'lyrics.changed': LyricsDocument | null
  'downloads.changed': DownloadTask
  'settings.changed': { keys: string[] }
  'theme.changed': { theme: 'light' | 'dark' }
  'rooms.changed': RoomState
  'devices.changed': AudioDevice[]
  'ai.changed': HostAiStatus
  'permissions.changed': { keys: string[] }
}

export const HOST_SERVICE_EVENT_NAMES = [
  'entries.selectionChanged',
  'player.progress',
  'track.started',
  'track.finished',
  'route.changed',
  'account.changed',
  'account.expired',
  'library.changed',
  'favorites.changed',
  'player.changed',
  'queue.changed',
  'lyrics.changed',
  'downloads.changed',
  'settings.changed',
  'theme.changed',
  'rooms.changed',
  'devices.changed',
  'ai.changed',
  'permissions.changed',
] as const satisfies readonly (keyof HostServiceEvents)[]

/** Contract first: availability must be checked before using services not connected by this Host. */
export interface HostServices {
  capabilities: {
    list(): Promise<ServiceAvailability[]>
    get(service: string): Promise<ServiceAvailability>
  }
  account: {
    getSession(call: ServiceCall): Promise<AccountSession>
    getProfile(call: ServiceCall): Promise<AccountProfile | null>
    /** Opens the application's own account page. Plugins do not implement login or receive its token. */
    openLogin(operation: OperationContext): Promise<void>
  }
  app: {
    operations:{list():Promise<OperationTool[]>}
    call<Name extends CallableOperation>(name:Name,input:OperationInputs[Name],call:ServiceCall):Promise<OperationToolResult<Name>>
    getInfo(): Promise<AppInfo>
    openSettings(section?: string): Promise<void>
    openExternal(url: string, call: ServiceCall): Promise<void>
  }
  player: {
    getState(call: ServiceCall): Promise<PlayerState>
    /** Resume playback when `track` is omitted, or play a queued/resolved track (`ResourceRef` or `ContentEntity`). */
    play(track: ResourceRef | ContentEntity | undefined, call: ServiceCall): Promise<void>
    pause(call: ServiceCall): Promise<void>
    next(call: ServiceCall): Promise<void>
    previous(call: ServiceCall): Promise<void>
    seek(positionMs: number, call: ServiceCall): Promise<void>
    setVolume(volume: number, call: ServiceCall): Promise<void>
    setMode(
      mode: { repeat?: PlayerState['repeat']; shuffle?: boolean; muted?: boolean },
      call: ServiceCall,
    ): Promise<void>
  }
  queue: {
    get(call: ServiceCall): Promise<QueueState>
    append(items: ContentEntity[], call: ServiceCall): Promise<QueueState>
    replace(items: ContentEntity[], call: ServiceCall): Promise<QueueState>
    remove(refs: ResourceRef[], call: ServiceCall): Promise<QueueState>
    reorder(refs: ResourceRef[], revision: string, call: ServiceCall): Promise<QueueState>
    /** Clear the local playback queue (participating in `queue.clear` operation hooks) and return the updated empty state. */
    clear(call: ServiceCall): Promise<QueueState>
  }
  favorites: {
    /** Batch-check whether local or online tracks are in the user's "我的喜欢" playlist. */
    contains(tracks: FavoriteTrackTarget[], call: ServiceCall): Promise<boolean[]>
    /** Check whether a single local playlist track, local music file, or online track is liked. */
    isLiked(track: FavoriteTrackTarget, call: ServiceCall): Promise<boolean>
    /** Get the currently loaded/playing track and whether it is liked in "我的喜欢". */
    getCurrent(call: ServiceCall): Promise<CurrentFavoriteState>
    /** Paginated list of tracks in the user's "我的喜欢" playlist. */
    list(cursor: string | undefined, call: ServiceCall): Promise<Page<ContentEntity>>
    add(tracks: (ResourceRef | ContentEntity)[], call: ServiceCall): Promise<void>
    remove(tracks: FavoriteTrackTarget[], call: ServiceCall): Promise<void>
    /** Toggle liked state for `track` (or the currently playing track when `undefined`) and return the new `liked` boolean. */
    toggle(track: FavoriteTrackTarget | undefined, call: ServiceCall): Promise<boolean>
  }
  history: { list(cursor: string | undefined, call: ServiceCall): Promise<Page<ContentEntity>> }
  downloads: {
    list(call: ServiceCall): Promise<DownloadTask[]>
    create(
      request: { tracks: (ResourceRef | ContentEntity)[]; quality?: string; directory?: DirectoryHandle },
      call: ServiceCall,
    ): Promise<DownloadTask[]>
    pause(ids: string[], call: ServiceCall): Promise<void>
    resume(ids: string[], call: ServiceCall): Promise<void>
    cancel(ids: string[], call: ServiceCall): Promise<void>
    retry(ids: string[], call: ServiceCall): Promise<void>
    reveal(id: string, call: ServiceCall): Promise<void>
  }
  files: {
    pick(
      request: { title?: string; extensions?: string[]; multiple?: boolean },
      operation: OperationContext,
    ): Promise<FileHandle[]>
    pickDirectory(operation: OperationContext): Promise<DirectoryHandle | null>
    readText(file: FileHandle, call: ServiceCall): Promise<string>
    readBase64(file: FileHandle, call: ServiceCall): Promise<string>
    saveText(
      request: { suggestedName: string; text: string },
      operation: OperationContext,
    ): Promise<FileHandle | null>
    writeText(file: FileHandle, text: string, call: ServiceCall): Promise<void>
  }
  clipboard: {
    readText(call: ServiceCall): Promise<string>
    writeText(text: string, call: ServiceCall): Promise<void>
  }
  localMusic: {
    list(cursor: string | undefined, call: ServiceCall): Promise<Page<ContentEntity>>
    scan(directories: DirectoryHandle[], call: ServiceCall): Promise<{ taskId: string }>
    getTags(track: ResourceRef, call: ServiceCall): Promise<JsonObject>
    writeTags(
      track: ResourceRef,
      tags: { title?: string; artists?: string[]; album?: string; lyrics?: LyricsDocument },
      call: ServiceCall,
    ): Promise<void>
  }
  settings: {
    /** Only explicit public setting names. Secret/unsafe settings are not part of this API. */
    get(keys: string[], call: ServiceCall): Promise<JsonObject>
    update(values: JsonObject, call: ServiceCall): Promise<void>
  }
  window: {
    control(
      action: 'show' | 'minimize' | 'maximize' | 'restore' | 'mini-player',
      call: ServiceCall,
    ): Promise<void>
  }
  hotkeys: {
    register(
      request: { id: string; accelerator: string; commandId: string },
      call: ServiceCall,
    ): Promise<Disposable>
  }
  sharing: {
    create(
      request: ShareDescriptor,
      call: ServiceCall,
    ): Promise<{ id: string; url: string; expiresAt?: number }>
    revoke(id: string, call: ServiceCall): Promise<void>
    resolve(url: string, operation: OperationContext): Promise<ShareDescriptor>
  }
  rooms: {
    getState(call: ServiceCall): Promise<RoomState>
    join(inviteCode: string, call: ServiceCall): Promise<RoomState>
    leave(call: ServiceCall): Promise<void>
    requestTrack(track: ResourceRef | ContentEntity, call: ServiceCall): Promise<void>
  }
  devices: {
    list(call: ServiceCall): Promise<AudioDevice[]>
    select(id: string, call: ServiceCall): Promise<void>
    refreshDlna(call: ServiceCall): Promise<AudioDevice[]>
    disconnectDlna(id: string, call: ServiceCall): Promise<boolean>
  }
  ai: {
    /**
     * Inspect Host AI readiness (`state`: `'ready' | 'disabled' | 'missing_api_key' | 'missing_base_url' | 'missing_model'`)
     * and active AI type (`provider`, `protocol`, `deployment`, `billingMode`, `model`) without triggering a billing permission prompt or exposing API keys.
     */
    getStatus(call?: ServiceCall): Promise<HostAiStatus>
    /** Single-turn text generation using the user's configured Host AI service (100% backwards-compatible). */
    generate(
      request: AiGenerateRequest,
      call: ServiceCall,
    ): Promise<{ text: string; model?: string }>
    /** Multi-turn stateless chat completion with optional custom `system` prompt using the Host AI model. */
    chat(
      request: AiChatRequest,
      call: ServiceCall,
    ): Promise<{ text: string; model: string }>
    /** Generate and extract structured JSON (`data`), optionally validated against a declarative `schema`. */
    generateJson<T extends JsonValue = JsonValue>(
      request: AiGenerateJsonRequest,
      call: ServiceCall,
    ): Promise<AiGenerateJsonResult<T>>
    /** Standalone encapsulated AI prompt composer widget (with suggestion chips) that collects user input without invoking the LLM yet. */
    promptInput(
      request: AiPromptInputRequest,
      operation: OperationContext,
    ): Promise<AiPromptInputResult>
    /** Standalone encapsulated structured multi-question / preference questionnaire widget (single-select, multi-select, custom answer). */
    askQuestions(
      request: AiAskQuestionsRequest,
      operation: OperationContext,
    ): Promise<AiAskQuestionsResult>
    /** Standalone encapsulated quick option capsule/card picker widget. */
    pickOption(
      request: AiPickOptionRequest,
      operation: OperationContext,
    ): Promise<AiPickOptionResult>
    /** Open the encapsulated Host AI Copilot drawer/studio, optionally prefilling or auto-sending a prompt. */
    openCopilot(
      request: AiOpenCopilotRequest | undefined,
      call: ServiceCall,
    ): Promise<AiOpenCopilotResult>
    /** Open the Host's native AI model configuration UI so plugins do not need to build API-key forms. */
    openSettings(operation: OperationContext): Promise<void>
    /** Open the Host's encapsulated streaming AI assistant dialog (Markdown prose, Stop/Retry/Copy/Confirm) and return the user-accepted result. */
    askDialog(
      request: AiAskDialogRequest,
      call: ServiceCall,
    ): Promise<AiAskDialogResult>
  }
  tasks: {
    schedule(
      request: { id: string; commandId: string; intervalMs: number },
      call: ServiceCall,
    ): Promise<{ id: string }>
    cancel(id: string, call: ServiceCall): Promise<void>
  }
  events: {
    on<K extends import('./events.js').OperationEventName>(
      event: K,
      listener: (value: import('./events.js').OperationEvent<K>) => void | Promise<void>,
    ): Disposable
    on<K extends keyof HostServiceEvents>(
      event: K,
      listener: (value: HostServiceEvents[K]) => void,
      call?: ServiceCall,
    ): Disposable
  }
}

export interface HostUI {
  dialogs: {
    confirm(request: { title: string; message: string; confirmText?: string }): Promise<boolean>
    prompt(request: {
      title: string
      label: string
      value?: string
      secret?: boolean
    }): Promise<string | null>
    pickPlaylist(request?: {
      location?: 'local' | 'cloud'
      writable?: boolean
    }): Promise<LibraryPlaylist | null>
  }
  navigation: {
    open(request: HostNavigationRequest): Promise<void>
  }
  notifications: {
    show(request: { title: string; body: string }, call: ServiceCall): Promise<void>
  }
  progress: {
    create(request: { title: string; cancellable?: boolean }): Promise<{ id: string }>
    update(id: string, request: { value?: number; message?: string }): Promise<void>
    close(id: string): Promise<void>
  }
}

export interface MenuContribution {
  id: string
  slot: 'playlist.import' | 'playlist.actions' | 'track.actions' | 'player.actions' | 'search.tools'
  title: string
  description?: string
  commandId: string
  icon?: IconRef
  when?: { kinds?: ('track' | 'playlist')[]; loggedIn?: boolean }
}

export type SerializedHostValue = JsonValue | AssetHandle
