import { assertContentPage } from '@shiqianjiang/ceru-plugin-sdk/music'
import { assertRemovableTracks, assertSearchRequest } from '@shiqianjiang/ceru-plugin-sdk/validate'
import { assertNavigationRequest, validatePluginRouteTarget } from '@shiqianjiang/ceru-plugin-sdk/navigation'
import type { PermissionName, PluginManifest } from '@shiqianjiang/ceru-plugin-sdk'
import {operationTool, toolInput, toolResult} from './operation-tools.js'
export {listOperationTools,operationTool,toolInput} from './operation-tools.js'
export {OPERATION_CATALOG} from './operation-catalog.js'

export interface ContractEntry {
  permission: PermissionName | null | ((data: any) => PermissionName | null)
  keyIndex?: number
  internal?: boolean
  positional?: boolean
  implicitKey?: boolean
  validate?: (data: any, manifest: PluginManifest) => void
  validateResult?: (value: any, data: any) => void
  dedupe?: (data: any) => string
  timeoutMs?: number
}
function externalUrl(data: any) {
  const url = new URL(data.args?.[0])
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password)
    throw Error('Invalid external URL')
}
function validateImport(data: any) {
  if (typeof data.requestId !== 'string' || !data.requestId || data.requestId.length > 128)
    throw Error('Invalid playlist import requestId')
  assertContentPage({ items: data.items })
}
function viewOperation(kind: 'open' | 'close' | 'state'): NonNullable<ContractEntry['validate']> {
  return ({ args }, manifest) => {
    const id = args[0]
    const viewId = kind === 'state' ? id : manifest.ui?.pages?.find(page => page.id === id)?.view ?? id
    const view = manifest.entry.views?.find(item => item.id === viewId)
    if (!view || (kind !== 'state' && !view.presentation)) throw Error('Unknown or non-overlay view')
    if (kind === 'close' && args.length === 1) return
    if (kind === 'open' && args.length === 1) return
    const value = args[1]
    if (kind === 'close' || args.length !== 2 || !value || typeof value !== 'object' || Array.isArray(value) || new TextEncoder().encode(JSON.stringify(value)).length > 256 * 1024) throw Error('Invalid view payload')
  }
}

const UNSAFE_FAVORITE_KEYS = new Set(['__proto__', 'prototype', 'constructor'])
const LEGACY_PUBLIC_TRACK_PLUGINS = new Set(['local.library', 'local.linglan-source'])

export function validateFavoriteTarget(target: unknown, manifest: PluginManifest): void {
  if (!target || typeof target !== 'object' || Array.isArray(target)) {
    throw Error('Invalid favorite track target: expected an object')
  }
  const record = target as Record<string, any>
  for (const key of Object.keys(record)) {
    if (UNSAFE_FAVORITE_KEYS.has(key)) throw Error('Unsafe favorite track property: ' + key)
  }
  const rawRef =
    record.ref && typeof record.ref === 'object' && !Array.isArray(record.ref)
      ? (record.ref as Record<string, any>)
      : record
  for (const key of Object.keys(rawRef)) {
    if (UNSAFE_FAVORITE_KEYS.has(key)) throw Error('Unsafe favorite track ref property: ' + key)
  }
  if (rawRef.kind !== undefined && rawRef.kind !== 'track') {
    throw Error('Favorites only accept track targets')
  }
  const providerId = rawRef.providerId ?? rawRef.source
  const id = rawRef.id
  if (
    typeof providerId !== 'string' ||
    !providerId.trim() ||
    providerId.length > 128 ||
    providerId === 'private'
  ) {
    throw Error('Favorite track target requires a valid providerId/source')
  }
  if (typeof id !== 'string' || !id.trim() || id.length > 512) {
    throw Error('Favorite track target requires a non-empty string id')
  }
  if (rawRef.connectionId !== undefined) {
    if (
      typeof rawRef.connectionId !== 'string' ||
      !rawRef.connectionId ||
      rawRef.connectionId.length > 128 ||
      rawRef.scope === 'provider'
    ) {
      throw Error('Invalid private connectionId on favorite track target')
    }
    if (
      rawRef.pluginId !== manifest.id ||
      !manifest.provides?.providers?.some((provider) => provider.id === providerId)
    ) {
      throw Error('Private account-bound track targets must belong to the calling plugin')
    }
  } else if (
    rawRef.pluginId !== undefined &&
    rawRef.scope !== 'provider' &&
    rawRef.pluginId !== manifest.id &&
    !LEGACY_PUBLIC_TRACK_PLUGINS.has(String(rawRef.pluginId))
  ) {
    throw Error('Private plugin track targets must belong to the calling plugin')
  }
}

function validateFavoriteTargetList(
  list: unknown,
  manifest: PluginManifest,
  maxItems: number,
): void {
  if (!Array.isArray(list) || list.length > maxItems) {
    throw Error(`Expected an array of 0..${maxItems} favorite track targets`)
  }
  for (const item of list) validateFavoriteTarget(item, manifest)
}

function validateCurrentFavoriteResult(value: unknown): void {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw Error('Invalid favorites.getCurrent result')
  }
  const record = value as Record<string, unknown>
  if (typeof record.liked !== 'boolean') {
    throw Error('favorites.getCurrent result requires boolean liked')
  }
  if (record.playlistId !== null && typeof record.playlistId !== 'string') {
    throw Error('favorites.getCurrent result requires string or null playlistId')
  }
  if (record.track !== null) {
    assertContentPage({ items: [record.track] })
  }
}

function isPlainRecord(value: unknown): value is Record<string, any> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  return Object.prototype.toString.call(value) === '[object Object]'
}

function assertNoOwnProtoDeep(value: unknown, label: string, depth = 0): void {
  if (depth > 64) throw Error(`${label}: JSON nesting exceeds maximum depth 64`)
  if (Array.isArray(value)) {
    for (const item of value) assertNoOwnProtoDeep(item, label, depth + 1)
    return
  }
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) {
      if (key === '__proto__') throw Error(`${label}: unsafe property key "__proto__"`)
      assertNoOwnProtoDeep((value as Record<string, unknown>)[key], label, depth + 1)
    }
  }
}

function validateCursorArg(cursor: unknown, label: string): void {
  if (cursor !== undefined && (typeof cursor !== 'string' || cursor.length > 128)) {
    throw Error(`Invalid ${label} cursor`)
  }
}

function validateQueueStateResult(value: unknown): void {
  if (!isPlainRecord(value)) throw Error('Invalid queue state result')
  assertContentPage({ items: value.items })
  if (
    !Number.isSafeInteger(value.currentIndex) ||
    value.currentIndex < -1 ||
    typeof value.revision !== 'string' ||
    !value.revision ||
    value.revision.length > 256
  ) {
    throw Error('Invalid queue state index or revision')
  }
}

function validateFileHandleArg(handle: unknown, kind: 'file' | 'directory'): void {
  if (
    !isPlainRecord(handle) ||
    handle.kind !== kind ||
    typeof handle.id !== 'string' ||
    !handle.id ||
    handle.id.length > 256
  ) {
    throw Error(`Invalid ${kind} handle`)
  }
}

function validateAiCommonOptions(req: Record<string, any>, label: string): void {
  if (Object.keys(req).some((k) => UNSAFE_FAVORITE_KEYS.has(k))) {
    throw Error(`Invalid ${label}: unsafe property key`)
  }
  if (
    req.system !== undefined &&
    (typeof req.system !== 'string' || req.system.length > 10_000)
  ) {
    throw Error(`Invalid ${label} system prompt: expected string <= 10000 chars`)
  }
  if (
    req.temperature !== undefined &&
    (typeof req.temperature !== 'number' ||
      !Number.isFinite(req.temperature) ||
      req.temperature < 0 ||
      req.temperature > 2)
  ) {
    throw Error(`Invalid ${label} temperature: expected number in 0..2`)
  }
  if (
    req.maxOutputChars != null &&
    (!Number.isSafeInteger(req.maxOutputChars) ||
      req.maxOutputChars < 1 ||
      req.maxOutputChars > 50_000)
  ) {
    throw Error(`Invalid ${label} maxOutputChars: expected integer in 1..50000`)
  }
  if (
    req.maxOutputTokens != null &&
    (!Number.isSafeInteger(req.maxOutputTokens) ||
      req.maxOutputTokens < 1 ||
      req.maxOutputTokens > 16_384)
  ) {
    throw Error(`Invalid ${label} maxOutputTokens: expected integer in 1..16384`)
  }
}

function validateAiSchemaValue(schema: Record<string, any>, value: unknown, path: string, depth = 0): void {
  if (depth > 8) return
  if (Array.isArray(schema.enum) && schema.enum.length > 0) {
    if (!schema.enum.some((candidate: unknown) => Object.is(candidate, value))) {
      throw Error(`AI JSON output at ${path} did not match enum ${JSON.stringify(schema.enum)}`)
    }
  }
  switch (schema.type) {
    case 'string':
      if (typeof value !== 'string') throw Error(`AI JSON output at ${path}: expected string`)
      if (typeof schema.minLength === 'number' && value.length < schema.minLength) {
        throw Error(`AI JSON output at ${path}: string shorter than minLength`)
      }
      if (typeof schema.maxLength === 'number' && value.length > schema.maxLength) {
        throw Error(`AI JSON output at ${path}: string exceeds maxLength`)
      }
      return
    case 'boolean':
      if (typeof value !== 'boolean') throw Error(`AI JSON output at ${path}: expected boolean`)
      return
    case 'number':
    case 'integer':
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw Error(`AI JSON output at ${path}: expected finite number`)
      }
      if (schema.type === 'integer' && !Number.isInteger(value)) {
        throw Error(`AI JSON output at ${path}: expected integer`)
      }
      if (typeof schema.minimum === 'number' && value < schema.minimum) {
        throw Error(`AI JSON output at ${path}: number < ${schema.minimum}`)
      }
      if (typeof schema.maximum === 'number' && value > schema.maximum) {
        throw Error(`AI JSON output at ${path}: number > ${schema.maximum}`)
      }
      return
    case 'array':
      if (!Array.isArray(value)) throw Error(`AI JSON output at ${path}: expected array`)
      if (typeof schema.minItems === 'number' && value.length < schema.minItems) {
        throw Error(`AI JSON output at ${path}: array has fewer than ${schema.minItems} items`)
      }
      if (typeof schema.maxItems === 'number' && value.length > schema.maxItems) {
        throw Error(`AI JSON output at ${path}: array exceeds ${schema.maxItems} items`)
      }
      if (isPlainRecord(schema.items)) {
        value.forEach((item, idx) =>
          validateAiSchemaValue(schema.items, item, `${path}[${idx}]`, depth + 1),
        )
      }
      return
    case 'object': {
      if (!isPlainRecord(value)) throw Error(`AI JSON output at ${path}: expected object`)
      const props = isPlainRecord(schema.properties) ? schema.properties : {}
      const required = Array.isArray(schema.required) ? schema.required : []
      for (const reqKey of required) {
        if (typeof reqKey === 'string' && !Object.hasOwn(value, reqKey)) {
          throw Error(`AI JSON output at ${path}: missing required field "${reqKey}"`)
        }
      }
      if (schema.additionalProperties === false) {
        for (const key of Object.keys(value)) {
          if (!Object.hasOwn(props, key)) {
            throw Error(`AI JSON output at ${path}: unexpected field "${key}"`)
          }
        }
      }
      for (const [k, propSchema] of Object.entries(props)) {
        if (Object.hasOwn(value, k) && isPlainRecord(propSchema)) {
          validateAiSchemaValue(propSchema, value[k], `${path}.${k}`, depth + 1)
        }
      }
      return
    }
    default:
      return
  }
}

const ALLOWED_AI_STATUS_KEYS = new Set([
  'configured',
  'enabled',
  'state',
  'reason',
  'provider',
  'providerLabel',
  'protocol',
  'deployment',
  'billingMode',
  'requiresApiKey',
  'hasApiKey',
  'hasBaseUrl',
  'model',
  'capabilities',
])

const ALLOWED_AI_OPEN_COPILOT_KEYS = new Set(['opened', 'configured', 'sent'])

const AI_SECRET_TOKEN_PATTERN =
  /(?:https?:\/\/|wss?:\/\/|\bsk-[A-Za-z0-9_-]{6,}|\bAIza[0-9A-Za-z_-]{10,}|\bgsk_[A-Za-z0-9_-]{8,}|\bxai-[A-Za-z0-9_-]{8,}|\brk-[A-Za-z0-9_-]{6,}|\bBearer\s+\S+|[?&](?:key|api_key|apikey|token|secret)=)/i

export function containsLikelyAiSecret(text: string): boolean {
  return AI_SECRET_TOKEN_PATTERN.test(text)
}

/**
 * Redacts endpoint URLs, query credentials, API keys, Bearer headers, and local user paths
 * from any error message before it crosses the CORE boundary to a plugin sandbox.
 */
export function redactPluginAiErrorMessage(rawMessage: string): string {
  return String(rawMessage || 'AI service error')
    .replace(/([?&](?:key|api_key|apikey|token|access_token|secret|password)=)[^&\s)'"]+/gi, '$1[REDACTED]')
    .replace(/https?:\/\/[^\s)'"<>]+/gi, '[REDACTED_URL]')
    .replace(/wss?:\/\/[^\s)'"<>]+/gi, '[REDACTED_URL]')
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
    .replace(
      /\b(?:sk-[A-Za-z0-9_-]{6,}|AIza[0-9A-Za-z_-]{10,}|rk-[A-Za-z0-9_-]{6,}|gsk_[A-Za-z0-9_-]{8,}|xai-[A-Za-z0-9_-]{8,}|ant-api[A-Za-z0-9_-]{6,})\b/g,
      '[REDACTED_KEY]',
    )
    .replace(
      /((?:api[_-]?key|secret|token|password|authorization)\s*[:=]\s*['"]?)[^\s,'";]+/gi,
      '$1[REDACTED]',
    )
    .replace(/[A-Za-z]:\\[^\s)'"<>]+/g, '[REDACTED_PATH]')
    .replace(/\/(?:Users|home|etc|var)\/[^\s)'"<>]+/g, '[REDACTED_PATH]')
    .slice(0, 280)
}

function validateAiOptionEntry(item: unknown, label: string): void {
  if (typeof item === 'string') {
    if (!item.trim() || item.length > 200) throw Error(`Invalid ${label} option string`)
    return
  }
  if (
    !isPlainRecord(item) ||
    Object.keys(item).some((k) => UNSAFE_FAVORITE_KEYS.has(k)) ||
    typeof item.label !== 'string' ||
    !item.label.trim() ||
    item.label.length > 200 ||
    typeof item.value !== 'string' ||
    !item.value.trim() ||
    item.value.length > 200 ||
    (item.description !== undefined &&
      (typeof item.description !== 'string' || item.description.length > 400))
  ) {
    throw Error(`Invalid ${label} option object`)
  }
}

function validateStorageCall(
  mode: 'get' | 'set' | 'delete',
  data: any,
  manifest: PluginManifest,
): void {
  if (
    !isPlainRecord(data) ||
    Object.keys(data).some(
      (k) => UNSAFE_FAVORITE_KEYS.has(k) || !['key', ...(mode === 'set' ? ['value'] : [])].includes(k),
    )
  ) {
    throw Error('Invalid storage request payload')
  }
  const selector = typeof data.key === 'string' ? { key: data.key } : data.key
  if (
    !isPlainRecord(selector) ||
    Object.keys(selector).some(
      (k) => UNSAFE_FAVORITE_KEYS.has(k) || !['key', 'pluginId', 'readableBy'].includes(k),
    )
  ) {
    throw Error('Invalid storage key selector')
  }
  if (
    typeof selector.key !== 'string' ||
    !selector.key ||
    selector.key.length > 256 ||
    UNSAFE_FAVORITE_KEYS.has(selector.key)
  ) {
    throw Error('Invalid storage key')
  }
  if (
    selector.pluginId !== undefined &&
    (typeof selector.pluginId !== 'string' ||
      !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(selector.pluginId))
  ) {
    throw Error('Invalid storage pluginId')
  }
  if (mode !== 'get' && selector.pluginId !== undefined && selector.pluginId !== manifest.id) {
    throw Error('Cannot mutate another plugin storage namespace')
  }
  if (mode !== 'set' && Object.hasOwn(selector, 'readableBy')) {
    throw Error('readableBy is only allowed on storage.set')
  }
  if (mode === 'set') {
    if (data.value === undefined) {
      throw Error('Storage value must be JSON-compatible (use null instead of undefined)')
    }
    assertNoOwnProtoDeep(data.value, 'storage.set')
    const bytes = new TextEncoder().encode(JSON.stringify(data.value)).byteLength
    if (bytes > 10 * 1024 * 1024) {
      throw Error('Single storage value exceeds 10 MiB limit')
    }
  }
}
export const CONTRACT = {
  'entries.selection': { permission: null, positional: true, validate: ({ args }) => {
    if (args.length) throw Error('entries.selection takes no arguments')
  } },
  'entries.invalidate': { permission: null, positional: true, dedupe: () => 'own', validate: ({ args }) => {
    if (args.length) throw Error('entries.invalidate takes no arguments')
  } },
  'music.sources': { permission: 'music.read', positional: true, implicitKey: true },
  'music.search': {
    permission: 'music.read',
    positional: true,
    keyIndex: 2,
    validate: ({ args }) => assertSearchRequest(args[1]),
  },
  'music.suggest': { permission: 'music.read', positional: true, keyIndex: 2 },
  'music.hotSearch': { permission: 'music.read', positional: true, keyIndex: 1 },
  'music.tracks.resolve': { permission: 'music.control', positional: true, keyIndex: 2 },
  'music.tracks.lyrics': { permission: 'music.read', positional: true, keyIndex: 1 },
  'music.tracks.artwork': { permission: 'music.read', positional: true, keyIndex: 1 },
  'music.playlists.search': {
    permission: 'music.read',
    positional: true,
    keyIndex: 2,
    validate: ({ args }) => assertSearchRequest(args[1]),
  },
  'music.playlists.categories': { permission: 'music.read', positional: true, keyIndex: 1 },
  'music.playlists.list': { permission: 'music.read', positional: true, keyIndex: 2 },
  'music.playlists.get': { permission: 'music.read', positional: true, keyIndex: 2 },
  'music.charts.list': { permission: 'music.read', positional: true, keyIndex: 1 },
  'music.charts.getTracks': { permission: 'music.read', positional: true, keyIndex: 2 },
  'music.importers.list': { permission: 'music.read', positional: true, implicitKey: true },
  'music.importers.parse': { permission: 'music.read', positional: true, keyIndex: 3 },
  'music.play': { permission: 'music.control', positional: true, keyIndex: 1 },
  'music.enqueue': { permission: 'music.control', positional: true, keyIndex: 2 },
  'services.capabilities.list': { permission: null },
  'services.capabilities.get': { permission: null },
  'services.account.getSession': { permission: 'account.profile', keyIndex: 0 },
  'services.account.getProfile': { permission: 'account.profile', keyIndex: 0 },
  'services.account.openLogin': { permission: null },
  'services.app.getInfo': { permission: null },
  'services.app.operations.list': {permission:null,validate:({args})=>{if(args.length)throw Error('Expected no arguments')}},
  'services.app.call': {permission:({args})=>operationTool(args[0]).permission,keyIndex:2,validate:({args})=>{
    if(args.length!==3 || typeof args[2]?.permissionKey!=='string' || (operationTool(args[0]).permission!==null && !args[2].permissionKey) || typeof args[2]?.operation?.id!=='string' || !args[2].operation.id || !Number.isFinite(args[2].operation.deadlineAt)) throw Error('Expected operation name, input and ServiceCall')
    toolInput(operationTool(args[0]).name,args[1])
  },validateResult:(value,{args})=>toolResult(operationTool(args[0]).name,value)},
  'services.app.openSettings': { permission: null },
  'services.app.openExternal': { permission: 'external.open', keyIndex: 1, validate: externalUrl },
  'services.player.getState': { permission: 'player.read', keyIndex: 0 },
  'services.player.play': {
    permission: 'player.control',
    keyIndex: 1,
    validate: ({ args }, manifest) => {
      if (args[0] !== undefined && args[0] !== null) validateFavoriteTarget(args[0], manifest)
    },
  },
  'services.player.pause': { permission: 'player.control', keyIndex: 0 },
  'services.player.next': { permission: 'player.control', keyIndex: 0 },
  'services.player.previous': { permission: 'player.control', keyIndex: 0 },
  'services.player.seek': {
    permission: 'player.control',
    keyIndex: 1,
    validate: ({ args }) => {
      if (typeof args[0] !== 'number' || !Number.isFinite(args[0]) || args[0] < 0) {
        throw Error('Invalid player.seek positionMs: expected non-negative finite number')
      }
    },
  },
  'services.player.setVolume': {
    permission: 'player.control',
    keyIndex: 1,
    validate: ({ args }) => {
      if (
        typeof args[0] !== 'number' ||
        !Number.isFinite(args[0]) ||
        args[0] < 0 ||
        args[0] > 1
      ) {
        throw Error('Invalid player.setVolume: expected finite number between 0 and 1')
      }
    },
  },
  'services.player.setMode': {
    permission: 'player.control',
    keyIndex: 1,
    validate: ({ args }) => {
      const mode = args[0]
      if (
        !isPlainRecord(mode) ||
        Object.keys(mode).some((k) => UNSAFE_FAVORITE_KEYS.has(k)) ||
        (mode.repeat !== undefined && !['off', 'one', 'all'].includes(mode.repeat)) ||
        (mode.shuffle !== undefined && typeof mode.shuffle !== 'boolean') ||
        (mode.muted !== undefined && typeof mode.muted !== 'boolean')
      ) {
        throw Error('Invalid player.setMode options')
      }
    },
  },
  'services.queue.get': {
    permission: 'player.read',
    keyIndex: 0,
    validateResult: validateQueueStateResult,
  },
  'services.queue.append': {
    permission: 'player.control',
    keyIndex: 1,
    validate: ({ args }, manifest) => {
      if (!Array.isArray(args[0]) || args[0].length > 1000) {
        throw Error('Expected 0..1000 tracks for queue.append')
      }
      assertContentPage({ items: args[0] })
      for (const item of args[0]) {
        if (item?.ref?.kind !== 'track') throw Error('Playback queue only accepts tracks')
        validateFavoriteTarget(item, manifest)
      }
    },
    validateResult: validateQueueStateResult,
  },
  'services.queue.replace': {
    permission: 'player.control',
    keyIndex: 1,
    validate: ({ args }, manifest) => {
      if (!Array.isArray(args[0]) || args[0].length > 1000) {
        throw Error('Expected 0..1000 tracks for queue.replace')
      }
      assertContentPage({ items: args[0] })
      for (const item of args[0]) {
        if (item?.ref?.kind !== 'track') throw Error('Playback queue only accepts tracks')
        validateFavoriteTarget(item, manifest)
      }
    },
    validateResult: validateQueueStateResult,
  },
  'services.queue.remove': {
    permission: 'player.control',
    keyIndex: 1,
    validate: ({ args }, manifest) => validateFavoriteTargetList(args[0], manifest, 1000),
    validateResult: validateQueueStateResult,
  },
  'services.queue.reorder': {
    permission: 'player.control',
    keyIndex: 2,
    validate: ({ args }, manifest) => {
      validateFavoriteTargetList(args[0], manifest, 1000)
      if (typeof args[1] !== 'string' || !args[1] || args[1].length > 256) {
        throw Error('Invalid queue.reorder revision')
      }
    },
    validateResult: validateQueueStateResult,
  },
  'services.queue.clear': {
    permission: 'player.control',
    keyIndex: 0,
    validateResult: validateQueueStateResult,
  },
  'services.favorites.contains': {
    permission: 'library.read',
    keyIndex: 1,
    validate: ({ args }, manifest) => validateFavoriteTargetList(args[0], manifest, 500),
    validateResult: (value, { args }) => {
      if (
        !Array.isArray(value) ||
        !Array.isArray(args?.[0]) ||
        value.length !== args[0].length ||
        value.some((item) => typeof item !== 'boolean')
      ) {
        throw Error('Invalid favorites.contains result')
      }
    },
  },
  'services.favorites.isLiked': {
    permission: 'library.read',
    keyIndex: 1,
    validate: ({ args }, manifest) => validateFavoriteTarget(args[0], manifest),
    validateResult: (value) => {
      if (typeof value !== 'boolean') throw Error('Invalid favorites.isLiked result')
    },
  },
  'services.favorites.getCurrent': {
    permission: 'library.read',
    keyIndex: 0,
    validateResult: validateCurrentFavoriteResult,
  },
  'services.favorites.list': {
    permission: 'library.read',
    keyIndex: 1,
    validate: ({ args }) => {
      if (args[0] !== undefined && (typeof args[0] !== 'string' || args[0].length > 128)) {
        throw Error('Invalid favorites.list cursor')
      }
    },
    validateResult: assertContentPage,
  },
  'services.favorites.add': {
    permission: 'library.write',
    keyIndex: 1,
    validate: ({ args }, manifest) => validateFavoriteTargetList(args[0], manifest, 200),
  },
  'services.favorites.remove': {
    permission: 'library.write',
    keyIndex: 1,
    validate: ({ args }, manifest) => validateFavoriteTargetList(args[0], manifest, 200),
  },
  'services.favorites.toggle': {
    permission: 'library.write',
    keyIndex: 1,
    validate: ({ args }, manifest) => {
      if (args[0] !== undefined && args[0] !== null) validateFavoriteTarget(args[0], manifest)
    },
    validateResult: (value) => {
      if (typeof value !== 'boolean') throw Error('Invalid favorites.toggle result')
    },
  },
  'services.history.list': {
    permission: 'player.read',
    keyIndex: 1,
    validate: ({ args }) => validateCursorArg(args[0], 'history.list'),
    validateResult: assertContentPage,
  },
  'services.downloads.list': { permission: 'downloads.manage', keyIndex: 0 },
  'services.downloads.create': {
    permission: 'downloads.create',
    keyIndex: 1,
    validate: ({ args }, manifest) => {
      const req = args[0]
      if (
        !isPlainRecord(req) ||
        Object.keys(req).some((k) => UNSAFE_FAVORITE_KEYS.has(k)) ||
        !Array.isArray(req.tracks) ||
        req.tracks.length < 1 ||
        req.tracks.length > 100
      ) {
        throw Error('Invalid downloads.create request: expected 1..100 tracks')
      }
      for (const track of req.tracks) validateFavoriteTarget(track, manifest)
      if (
        req.quality !== undefined &&
        (typeof req.quality !== 'string' || !/^[\w.-]{0,64}$/.test(req.quality))
      ) {
        throw Error('Invalid downloads.create quality')
      }
      if (req.directory !== undefined) validateFileHandleArg(req.directory, 'directory')
    },
  },
  'services.downloads.pause': {
    permission: 'downloads.manage',
    keyIndex: 1,
    validate: ({ args }) => {
      if (
        !Array.isArray(args[0]) ||
        args[0].length < 1 ||
        args[0].length > 100 ||
        !args[0].every((id) => typeof id === 'string' && id.length > 0 && id.length <= 256)
      ) {
        throw Error('Invalid download task ID list')
      }
    },
  },
  'services.downloads.resume': {
    permission: 'downloads.manage',
    keyIndex: 1,
    validate: ({ args }) => {
      if (
        !Array.isArray(args[0]) ||
        args[0].length < 1 ||
        args[0].length > 100 ||
        !args[0].every((id) => typeof id === 'string' && id.length > 0 && id.length <= 256)
      ) {
        throw Error('Invalid download task ID list')
      }
    },
  },
  'services.downloads.cancel': {
    permission: 'downloads.manage',
    keyIndex: 1,
    validate: ({ args }) => {
      if (
        !Array.isArray(args[0]) ||
        args[0].length < 1 ||
        args[0].length > 100 ||
        !args[0].every((id) => typeof id === 'string' && id.length > 0 && id.length <= 256)
      ) {
        throw Error('Invalid download task ID list')
      }
    },
  },
  'services.downloads.retry': {
    permission: 'downloads.manage',
    keyIndex: 1,
    validate: ({ args }) => {
      if (
        !Array.isArray(args[0]) ||
        args[0].length < 1 ||
        args[0].length > 100 ||
        !args[0].every((id) => typeof id === 'string' && id.length > 0 && id.length <= 256)
      ) {
        throw Error('Invalid download task ID list')
      }
    },
  },
  'services.downloads.reveal': {
    permission: 'downloads.manage',
    keyIndex: 1,
    validate: ({ args }) => {
      if (typeof args[0] !== 'string' || !args[0] || args[0].length > 256) {
        throw Error('Invalid download task ID')
      }
    },
  },
  'services.files.pick': { permission: null },
  'services.files.pickDirectory': { permission: null },
  'services.files.readText': {
    permission: 'files.read',
    keyIndex: 1,
    validate: ({ args }) => validateFileHandleArg(args[0], 'file'),
  },
  'services.files.readBase64': {
    permission: 'files.read',
    keyIndex: 1,
    validate: ({ args }) => validateFileHandleArg(args[0], 'file'),
  },
  'services.files.saveText': {
    permission: null,
    validate: ({ args }) => {
      const req = args[0]
      if (
        !isPlainRecord(req) ||
        (req.suggestedName !== undefined &&
          (typeof req.suggestedName !== 'string' || req.suggestedName.length > 255)) ||
        typeof req.text !== 'string' ||
        new TextEncoder().encode(req.text).byteLength > 16 * 1024 * 1024
      ) {
        throw Error('Invalid files.saveText request')
      }
    },
  },
  'services.files.writeText': {
    permission: 'files.write',
    keyIndex: 2,
    validate: ({ args }) => {
      validateFileHandleArg(args[0], 'file')
      if (
        typeof args[1] !== 'string' ||
        new TextEncoder().encode(args[1]).byteLength > 16 * 1024 * 1024
      ) {
        throw Error('Invalid files.writeText content')
      }
    },
  },
  'services.clipboard.readText': { permission: 'clipboard.read', keyIndex: 0 },
  'services.clipboard.writeText': {
    permission: 'clipboard.write',
    keyIndex: 1,
    validate: ({ args }) => {
      if (
        typeof args[0] !== 'string' ||
        new TextEncoder().encode(args[0]).byteLength > 1024 * 1024
      ) {
        throw Error('Invalid clipboard.writeText: expected string <= 1 MiB')
      }
    },
  },
  'services.localMusic.list': {
    permission: 'localMusic.read',
    keyIndex: 1,
    validate: ({ args }) => validateCursorArg(args[0], 'localMusic.list'),
    validateResult: assertContentPage,
  },
  'services.localMusic.scan': {
    permission: 'localMusic.read',
    keyIndex: 1,
    validate: ({ args }) => {
      if (!Array.isArray(args[0]) || args[0].length < 1 || args[0].length > 32) {
        throw Error('Invalid localMusic.scan directories: expected 1..32 directory handles')
      }
      for (const dir of args[0]) validateFileHandleArg(dir, 'directory')
    },
  },
  'services.localMusic.getTags': {
    permission: 'localMusic.read',
    keyIndex: 1,
    validate: ({ args }, manifest) => validateFavoriteTarget(args[0], manifest),
  },
  'services.localMusic.writeTags': {
    permission: 'localMusic.write',
    keyIndex: 2,
    validate: ({ args }, manifest) => {
      validateFavoriteTarget(args[0], manifest)
      if (
        !isPlainRecord(args[1]) ||
        Object.keys(args[1]).some((k) => UNSAFE_FAVORITE_KEYS.has(k)) ||
        (args[1].title !== undefined &&
          (typeof args[1].title !== 'string' || args[1].title.length > 512)) ||
        (args[1].album !== undefined &&
          (typeof args[1].album !== 'string' || args[1].album.length > 512)) ||
        (args[1].artists !== undefined &&
          (!Array.isArray(args[1].artists) ||
            args[1].artists.length > 32 ||
            !args[1].artists.every((a: unknown) => typeof a === 'string' && a.length <= 256)))
      ) {
        throw Error('Invalid localMusic.writeTags payload')
      }
    },
  },
  'services.settings.get': {
    permission: 'settings.read',
    keyIndex: 1,
    validate: ({ args }) => {
      if (
        !Array.isArray(args[0]) ||
        args[0].length > 50 ||
        !args[0].every(
          (k) =>
            typeof k === 'string' &&
            k.length > 0 &&
            k.length <= 128 &&
            !UNSAFE_FAVORITE_KEYS.has(k),
        )
      ) {
        throw Error('Invalid settings.get keys')
      }
    },
  },
  'services.settings.update': {
    permission: 'settings.write',
    keyIndex: 1,
    validate: ({ args }) => {
      if (!isPlainRecord(args[0]) || Object.keys(args[0]).some((k) => UNSAFE_FAVORITE_KEYS.has(k))) {
        throw Error('Invalid settings.update payload')
      }
      assertNoOwnProtoDeep(args[0], 'settings.update')
      if (new TextEncoder().encode(JSON.stringify(args[0])).byteLength > 32_768) {
        throw Error('settings.update payload exceeds 32 KiB')
      }
    },
  },
  'services.window.control': {
    permission: 'window.control',
    keyIndex: 1,
    validate: ({ args }) => {
      if (!['show', 'minimize', 'maximize', 'restore', 'mini-player'].includes(args[0])) {
        throw Error('Invalid window.control action')
      }
    },
  },
  'services.hotkeys.register': {
    permission: 'hotkeys.register',
    keyIndex: 1,
    validate: ({ args }, manifest) => {
      const req = args[0]
      if (
        !isPlainRecord(req) ||
        typeof req.id !== 'string' ||
        !/^[A-Za-z0-9._-]{1,80}$/.test(req.id) ||
        typeof req.accelerator !== 'string' ||
        !req.accelerator.trim() ||
        req.accelerator.length > 128 ||
        typeof req.commandId !== 'string' ||
        !manifest.provides?.actions?.some((action) => action.id === req.commandId)
      ) {
        throw Error('Invalid hotkeys.register declaration')
      }
    },
  },
  'services.hotkeys.unregister': { permission: null, internal: true },
  'services.sharing.create': { permission: 'sharing.publish', keyIndex: 1 },
  'services.sharing.revoke': {
    permission: 'sharing.revoke',
    keyIndex: 1,
    validate: ({ args }) => {
      if (typeof args[0] !== 'string' || !args[0] || args[0].length > 512) {
        throw Error('Invalid sharing.revoke id')
      }
    },
  },
  'services.sharing.resolve': { permission: null },
  'services.rooms.getState': { permission: 'rooms.read', keyIndex: 0 },
  'services.rooms.join': {
    permission: 'rooms.control',
    keyIndex: 1,
    validate: ({ args }) => {
      if (typeof args[0] !== 'string' || !args[0].trim() || args[0].length > 128) {
        throw Error('Invalid rooms.join inviteCode')
      }
    },
  },
  'services.rooms.leave': { permission: 'rooms.control', keyIndex: 0 },
  'services.rooms.requestTrack': {
    permission: 'rooms.control',
    keyIndex: 1,
    validate: ({ args }, manifest) => validateFavoriteTarget(args[0], manifest),
  },
  'services.devices.list': { permission: 'devices.control', keyIndex: 0 },
  'services.devices.refreshDlna': { permission: 'devices.control', keyIndex: 0 },
  'services.devices.disconnectDlna': {
    permission: 'devices.control',
    keyIndex: 1,
    validate: ({ args }) => {
      if (typeof args[0] !== 'string' || !args[0].trim() || args[0].length > 512) {
        throw Error('Invalid DLNA device ID')
      }
    },
  },
  'services.devices.select': {
    permission: 'devices.control',
    keyIndex: 1,
    validate: ({ args }) => {
      if (typeof args[0] !== 'string' || !args[0].trim() || args[0].length > 512) {
        throw Error('Invalid audio device ID')
      }
    },
  },
  'services.ai.getStatus': {
    permission: null,
    validateResult: (value) => {
      if (
        !isPlainRecord(value) ||
        Object.keys(value).some((key) => !ALLOWED_AI_STATUS_KEYS.has(key)) ||
        typeof value.configured !== 'boolean' ||
        typeof value.enabled !== 'boolean' ||
        !['ready', 'disabled', 'missing_api_key', 'missing_base_url', 'missing_model'].includes(
          value.state,
        ) ||
        (value.reason !== undefined &&
          (typeof value.reason !== 'string' || containsLikelyAiSecret(value.reason))) ||
        typeof value.provider !== 'string' ||
        containsLikelyAiSecret(value.provider) ||
        typeof value.providerLabel !== 'string' ||
        containsLikelyAiSecret(value.providerLabel) ||
        !['deepseek', 'openai', 'anthropic', 'google', 'openai-compatible'].includes(
          value.protocol,
        ) ||
        !['cloud', 'local', 'custom'].includes(value.deployment) ||
        !['metered_api', 'free_local', 'custom_endpoint'].includes(value.billingMode) ||
        typeof value.requiresApiKey !== 'boolean' ||
        typeof value.hasApiKey !== 'boolean' ||
        typeof value.hasBaseUrl !== 'boolean' ||
        typeof value.model !== 'string' ||
        containsLikelyAiSecret(value.model) ||
        !isPlainRecord(value.capabilities) ||
        Object.keys(value.capabilities).some(
          (k) => !['streaming', 'jsonOutput', 'multiTurn', 'copilot'].includes(k),
        ) ||
        typeof value.capabilities.streaming !== 'boolean' ||
        typeof value.capabilities.jsonOutput !== 'boolean' ||
        typeof value.capabilities.multiTurn !== 'boolean' ||
        typeof value.capabilities.copilot !== 'boolean'
      ) {
        throw Error('Invalid ai.getStatus result')
      }
    },
  },
  'services.ai.generate': {
    permission: 'ai.use',
    keyIndex: 1,
    validate: ({ args }) => {
      const req = args[0]
      if (
        !isPlainRecord(req) ||
        typeof req.prompt !== 'string' ||
        !req.prompt.trim() ||
        req.prompt.length > 20_000
      ) {
        throw Error('Invalid ai.generate request')
      }
      validateAiCommonOptions(req, 'ai.generate')
    },
    validateResult: (value) => {
      if (
        !isPlainRecord(value) ||
        Object.keys(value).some((k) => k !== 'text' && k !== 'model') ||
        typeof value.text !== 'string' ||
        (value.model !== undefined &&
          (typeof value.model !== 'string' || containsLikelyAiSecret(value.model)))
      ) {
        throw Error('Invalid ai.generate result')
      }
    },
  },
  'services.ai.chat': {
    permission: 'ai.use',
    keyIndex: 1,
    validate: ({ args }) => {
      const req = args[0]
      if (
        !isPlainRecord(req) ||
        !Array.isArray(req.messages) ||
        req.messages.length < 1 ||
        req.messages.length > 64
      ) {
        throw Error('Invalid ai.chat request: expected 1..64 messages')
      }
      validateAiCommonOptions(req, 'ai.chat')
      let totalChars = 0
      for (const msg of req.messages) {
        if (
          !isPlainRecord(msg) ||
          Object.keys(msg).some((k) => UNSAFE_FAVORITE_KEYS.has(k)) ||
          !['user', 'assistant'].includes(msg.role) ||
          typeof msg.content !== 'string' ||
          !msg.content.trim() ||
          msg.content.length > 20_000
        ) {
          throw Error('Invalid ai.chat message entry')
        }
        totalChars += msg.content.length
      }
      if (totalChars > 60_000) {
        throw Error('ai.chat total message content exceeds 60000 characters')
      }
    },
    validateResult: (value) => {
      if (
        !isPlainRecord(value) ||
        Object.keys(value).some((k) => k !== 'text' && k !== 'model') ||
        typeof value.text !== 'string' ||
        typeof value.model !== 'string' ||
        containsLikelyAiSecret(value.model)
      ) {
        throw Error('Invalid ai.chat result')
      }
    },
  },
  'services.ai.generateJson': {
    permission: 'ai.use',
    keyIndex: 1,
    validate: ({ args }) => {
      const req = args[0]
      if (
        !isPlainRecord(req) ||
        typeof req.prompt !== 'string' ||
        !req.prompt.trim() ||
        req.prompt.length > 20_000
      ) {
        throw Error('Invalid ai.generateJson request')
      }
      validateAiCommonOptions(req, 'ai.generateJson')
      if (req.schema !== undefined) {
        if (!isPlainRecord(req.schema)) throw Error('Invalid ai.generateJson schema')
        assertNoOwnProtoDeep(req.schema, 'ai.generateJson.schema')
        if (new TextEncoder().encode(JSON.stringify(req.schema)).byteLength > 32_768) {
          throw Error('ai.generateJson schema exceeds 32 KiB')
        }
      }
    },
    validateResult: (value, { args }) => {
      if (
        !isPlainRecord(value) ||
        Object.keys(value).some((k) => k !== 'data' && k !== 'rawText' && k !== 'model') ||
        value.data === undefined ||
        typeof value.rawText !== 'string' ||
        typeof value.model !== 'string' ||
        containsLikelyAiSecret(value.model)
      ) {
        throw Error('Invalid ai.generateJson result')
      }
      assertNoOwnProtoDeep(value.data, 'ai.generateJson.result')
      if (new TextEncoder().encode(JSON.stringify(value.data)).byteLength > 512 * 1024) {
        throw Error('ai.generateJson output exceeds 512 KiB')
      }
      const schema = args?.[0]?.schema
      if (isPlainRecord(schema)) {
        validateAiSchemaValue(schema, value.data, 'data')
      }
    },
  },
  'services.ai.promptInput': {
    permission: null,
    timeoutMs: 300_000,
    validate: ({ args }) => {
      const req = args[0]
      if (
        !isPlainRecord(req) ||
        Object.keys(req).some((k) => UNSAFE_FAVORITE_KEYS.has(k)) ||
        (req.title !== undefined &&
          (typeof req.title !== 'string' || req.title.length > 120)) ||
        (req.description !== undefined &&
          (typeof req.description !== 'string' || req.description.length > 500)) ||
        (req.placeholder !== undefined &&
          (typeof req.placeholder !== 'string' || req.placeholder.length > 240)) ||
        (req.initialValue !== undefined &&
          (typeof req.initialValue !== 'string' || req.initialValue.length > 20_000)) ||
        (req.submitText !== undefined &&
          (typeof req.submitText !== 'string' || req.submitText.length > 40)) ||
        (req.suggestions !== undefined &&
          (!Array.isArray(req.suggestions) ||
            req.suggestions.length > 8 ||
            !req.suggestions.every(
              (s: unknown) => typeof s === 'string' && s.trim().length > 0 && s.length <= 200,
            )))
      ) {
        throw Error('Invalid ai.promptInput request')
      }
    },
    validateResult: (value) => {
      if (
        !isPlainRecord(value) ||
        typeof value.submitted !== 'boolean' ||
        typeof value.prompt !== 'string'
      ) {
        throw Error('Invalid ai.promptInput result')
      }
    },
  },
  'services.ai.askQuestions': {
    permission: null,
    timeoutMs: 300_000,
    validate: ({ args }) => {
      const req = args[0]
      if (
        !isPlainRecord(req) ||
        Object.keys(req).some((k) => UNSAFE_FAVORITE_KEYS.has(k)) ||
        (req.title !== undefined &&
          (typeof req.title !== 'string' || req.title.length > 120)) ||
        (req.description !== undefined &&
          (typeof req.description !== 'string' || req.description.length > 500)) ||
        (req.submitText !== undefined &&
          (typeof req.submitText !== 'string' || req.submitText.length > 40)) ||
        (req.allowSkip !== undefined && typeof req.allowSkip !== 'boolean') ||
        !Array.isArray(req.questions) ||
        req.questions.length < 1 ||
        req.questions.length > 6
      ) {
        throw Error('Invalid ai.askQuestions request: expected 1..6 questions')
      }
      const seenIds = new Set<string>()
      for (const q of req.questions) {
        if (
          !isPlainRecord(q) ||
          Object.keys(q).some((k) => UNSAFE_FAVORITE_KEYS.has(k)) ||
          typeof q.id !== 'string' ||
          !q.id.trim() ||
          q.id.length > 64 ||
          UNSAFE_FAVORITE_KEYS.has(q.id) ||
          seenIds.has(q.id) ||
          typeof q.question !== 'string' ||
          !q.question.trim() ||
          q.question.length > 300 ||
          !Array.isArray(q.options) ||
          q.options.length < 1 ||
          q.options.length > 12 ||
          (q.multiple !== undefined && typeof q.multiple !== 'boolean') ||
          (q.allowCustom !== undefined && typeof q.allowCustom !== 'boolean') ||
          (q.placeholder !== undefined &&
            (typeof q.placeholder !== 'string' || q.placeholder.length > 200))
        ) {
          throw Error('Invalid ai.askQuestions question item')
        }
        seenIds.add(q.id)
        for (const opt of q.options) validateAiOptionEntry(opt, 'ai.askQuestions')
      }
    },
    validateResult: (value) => {
      if (
        !isPlainRecord(value) ||
        !['submit', 'skip', 'cancelled'].includes(value.action) ||
        !isPlainRecord(value.answers)
      ) {
        throw Error('Invalid ai.askQuestions result')
      }
      assertNoOwnProtoDeep(value.answers, 'ai.askQuestions.answers')
    },
  },
  'services.ai.pickOption': {
    permission: null,
    timeoutMs: 300_000,
    validate: ({ args }) => {
      const req = args[0]
      if (
        !isPlainRecord(req) ||
        Object.keys(req).some((k) => UNSAFE_FAVORITE_KEYS.has(k)) ||
        typeof req.title !== 'string' ||
        !req.title.trim() ||
        req.title.length > 120 ||
        (req.description !== undefined &&
          (typeof req.description !== 'string' || req.description.length > 500)) ||
        !Array.isArray(req.options) ||
        req.options.length < 2 ||
        req.options.length > 12
      ) {
        throw Error('Invalid ai.pickOption request: expected title and 2..12 options')
      }
      for (const opt of req.options) validateAiOptionEntry(opt, 'ai.pickOption')
    },
    validateResult: (value) => {
      if (
        !isPlainRecord(value) ||
        typeof value.selected !== 'boolean' ||
        (value.value !== null && typeof value.value !== 'string')
      ) {
        throw Error('Invalid ai.pickOption result')
      }
    },
  },
  'services.ai.openCopilot': {
    permission: 'ai.use',
    keyIndex: 1,
    validate: ({ args }) => {
      const req = args[0]
      if (req === undefined || req === null) return
      if (
        !isPlainRecord(req) ||
        Object.keys(req).some((k) => UNSAFE_FAVORITE_KEYS.has(k)) ||
        (req.prompt !== undefined &&
          (typeof req.prompt !== 'string' || req.prompt.length > 20_000)) ||
        (req.autoSend !== undefined && typeof req.autoSend !== 'boolean') ||
        (req.newSession !== undefined && typeof req.newSession !== 'boolean') ||
        (req.sessionTitle !== undefined &&
          (typeof req.sessionTitle !== 'string' || req.sessionTitle.length > 120)) ||
        (req.tab !== undefined &&
          !['chat', 'skills', 'tools', 'settings'].includes(req.tab)) ||
        (req.studio !== undefined && typeof req.studio !== 'boolean')
      ) {
        throw Error('Invalid ai.openCopilot options')
      }
    },
    validateResult: (value) => {
      if (
        !isPlainRecord(value) ||
        Object.keys(value).some((k) => !ALLOWED_AI_OPEN_COPILOT_KEYS.has(k)) ||
        typeof value.opened !== 'boolean' ||
        typeof value.configured !== 'boolean' ||
        typeof value.sent !== 'boolean'
      ) {
        throw Error('Invalid ai.openCopilot result')
      }
    },
  },
  'services.ai.openSettings': { permission: null },
  'services.ai.askDialog': {
    permission: 'ai.use',
    keyIndex: 1,
    timeoutMs: 300_000,
    validate: ({ args }) => {
      const req = args[0]
      if (
        !isPlainRecord(req) ||
        typeof req.prompt !== 'string' ||
        !req.prompt.trim() ||
        req.prompt.length > 20_000 ||
        (req.title !== undefined &&
          (typeof req.title !== 'string' || req.title.length > 120)) ||
        (req.description !== undefined &&
          (typeof req.description !== 'string' || req.description.length > 500)) ||
        (req.confirmText !== undefined &&
          (typeof req.confirmText !== 'string' || req.confirmText.length > 40)) ||
        (req.editable !== undefined && typeof req.editable !== 'boolean')
      ) {
        throw Error('Invalid ai.askDialog request')
      }
      validateAiCommonOptions(req, 'ai.askDialog')
    },
    validateResult: (value) => {
      if (
        !isPlainRecord(value) ||
        Object.keys(value).some((k) => k !== 'accepted' && k !== 'text' && k !== 'model') ||
        typeof value.accepted !== 'boolean' ||
        typeof value.text !== 'string' ||
        typeof value.model !== 'string' ||
        containsLikelyAiSecret(value.model)
      ) {
        throw Error('Invalid ai.askDialog result')
      }
    },
  },
  'services.tasks.schedule': {
    permission: 'background.run',
    keyIndex: 1,
    validate: ({ args }, manifest) => {
      const req = args[0]
      if (
        !isPlainRecord(req) ||
        typeof req.id !== 'string' ||
        !/^[A-Za-z0-9._-]{1,80}$/.test(req.id) ||
        !Number.isSafeInteger(req.intervalMs) ||
        req.intervalMs < 60_000 ||
        req.intervalMs > 86_400_000 ||
        typeof req.commandId !== 'string' ||
        !manifest.provides?.actions?.some((action) => action.id === req.commandId)
      ) {
        throw Error('Invalid tasks.schedule declaration')
      }
    },
  },
  'services.tasks.cancel': {
    permission: 'background.run',
    keyIndex: 1,
    validate: ({ args }) => {
      if (typeof args[0] !== 'string' || !/^[A-Za-z0-9._-]{1,80}$/.test(args[0])) {
        throw Error('Invalid tasks.cancel task ID')
      }
    },
  },
  'library.playlists.list': { permission: 'library.read' },
  'library.playlists.getTracks': { permission: 'library.read', validateResult: assertContentPage },
  'library.playlists.import': {
    permission: 'library.write',
    validate: validateImport,
    dedupe: (data) => data.requestId,
  },
  'library.playlists.removeTracks': {
    permission: 'library.delete',
    validate: (data) => assertRemovableTracks(data.items),
  },
  'library.playlists.clearPlaylist': { permission: 'library.delete' },
  'config.get': { permission: null },
  'http.request': { permission: 'network.request' },
  'server.start': { permission: 'network.serve', implicitKey: true, internal: true, validate: (data, manifest) => {
    if (data.port !== undefined && (!Number.isInteger(data.port) || data.port < 0 || data.port > 65535)) throw Error('Invalid server port')
    if (data.lan !== undefined && typeof data.lan !== 'boolean') throw Error('Invalid server LAN mode')
    if (data.lan && !manifest.uses?.permissions?.some(row => row.name === 'network.serve.lan')) throw Error('Undeclared LAN server permission')
  } },
  'server.stop': { permission: null, internal: true },
  'permissions.query': { permission: null },
  'permissions.request': { permission: null },
  'permissions.getGranted': { permission: null },
  'permissions.requestGroup': { permission: null },
  'sockets.connect': { permission: 'network.socket', internal: true },
  'sockets.send': { permission: null, internal: true },
  'sockets.disconnect': { permission: null, internal: true },
  'storage.get': {
    permission: null,
    validate: (data, manifest) => validateStorageCall('get', data, manifest),
  },
  'storage.set': {
    permission: null,
    validate: (data, manifest) => validateStorageCall('set', data, manifest),
  },
  'storage.delete': {
    permission: null,
    validate: (data, manifest) => validateStorageCall('delete', data, manifest),
  },
  'guests.list': { permission: null },
  'guests.import': { permission: 'guests.manage' },
  'guests.select': { permission: 'guests.manage' },
  'guests.remove': { permission: 'guests.manage' },
  'guests.invoke': { permission: 'guests.run' },
  'ui.pages.open': { permission: null, positional: true, validate: viewOperation('open') },
  'ui.pages.close': { permission: null, positional: true, validate: viewOperation('close') },
  'ui.views.setState': { permission: null, positional: true, validate: viewOperation('state') },
  'ui.dialogs.confirm': { permission: null },
  'ui.dialogs.prompt': { permission: null },
  'ui.dialogs.pickPlaylist': { permission: null },
  'ui.navigation.open': { permission: null, validate: assertNavigationRequest },
  'accounts.current': { permission: null, internal: true, validate: (data, manifest) => {
    if (!manifest.provides?.accounts?.some(account => account.id === data.accountId)) throw Error('Unknown account declaration')
  } },
  'accounts.reportExpired': { permission: 'credentials.use', implicitKey: true, internal: true, validate: (data, manifest) => {
    if (!manifest.provides?.accounts?.some(account => account.id === data.accountId)) throw Error('Unknown account declaration')
    if (typeof data.connectionId !== 'string' || !data.connectionId || data.connectionId.length > 128 || data.credential?.kind !== 'credential' || typeof data.credential.id !== 'string' || !data.credential.id || data.credential.id.length > 128) throw Error('Invalid account credential reference')
  } },
  'accounts.form': { permission: null, internal: true, timeoutMs: 120000 },
  'accounts.qrcode': { permission: null, internal: true, timeoutMs: 305000 },
  'accounts.oauth': { permission: null, internal: true, timeoutMs: 305000 },
  'accounts.browser': { permission: null, internal: true, timeoutMs: 305000 },
  'credentials.get': { permission: 'credentials.use', implicitKey: true, internal: true },
  'router.current': { permission: null },
  'router.push': { permission: null, validate: (data, manifest) => { validatePluginRouteTarget(data,manifest) } },
  'ui.playlistImport.open': { permission: null },
  'ui.pluginUpdate.request': { permission: null },
  'ui.notifications.show': { permission: 'notifications.system' },
  'ui.progress.create': { permission: null, positional: true },
  'ui.progress.update': { permission: null, positional: true },
  'ui.progress.close': { permission: null, positional: true },
  'operations.cancel': { permission: null, internal: true },
  'plugins.use': { permission: 'services.consume', internal: true, implicitKey: true },
  'plugins.list': { permission: 'services.consume', internal: true, implicitKey: true },
  'plugins.invoke': { permission: 'services.consume', internal: true, implicitKey: true, timeoutMs: 30000 },
  'plugins.registerService': { permission: null, internal: true },
  'hooks.register': { permission: null, internal: true },
  'hooks.invalidate': {
    permission: null,
    internal: true,
    dedupe: (data) => String(data?.name ?? '*'),
  },
  'events.register': { permission: null, internal: true },
  'hooks.resolveNext': {permission:'player.intercept',internal:true,implicitKey:true},
  'hooks.next': { permission: 'player.intercept', internal: true, implicitKey: true },
  'hooks.accountNext': { permission: 'account.intercept', internal: true, implicitKey: true },
  'hooks.windowNext': { permission: 'window.intercept', internal: true, implicitKey: true },
  'hooks.lyricsNext': { permission: 'lyrics.intercept', internal: true, implicitKey: true },
  'hooks.downloadsNext': { permission: 'downloads.intercept', internal: true, implicitKey: true },
  'hooks.sharingNext': { permission: 'sharing.intercept', internal: true, implicitKey: true },
  'hooks.linksNext': { permission: 'links.intercept', internal: true, implicitKey: true },
  'hooks.notificationsNext': { permission: 'notifications.intercept', internal: true, implicitKey: true },
  'hooks.libraryNext': { permission: 'library.intercept', internal: true, implicitKey: true },
  'hooks.searchNext': { permission: 'search.intercept', internal: true, implicitKey: true },
  'surface.invoke': { permission: null, internal: true },
} as const satisfies Record<string, ContractEntry>
export type RpcMethod = keyof typeof CONTRACT

type Branch<Path extends string, Value> = Path extends `${infer Parent}.${infer Child}`
  ? { [Key in Parent]: Branch<Child, Value> }
  : { [Key in Path]: Value }
type Intersection<T> = (T extends unknown ? (value: T) => void : never) extends (
  value: infer U,
) => void
  ? U
  : never
type Names = Intersection<{ [Key in RpcMethod]: Branch<Key, Key> }[RpcMethod]>
function insert(root: Record<string, any>, path: string, value: unknown) {
  const parts = path.split('.')
  const leaf = parts.pop()!
  let target = root
  for (const part of parts) target = target[part] ??= Object.create(null)
  target[leaf] = value
}
const names = Object.create(null)
for (const method of Object.keys(CONTRACT)) insert(names, method, method)
export const RPC = names as Names
export function createRpcMethods(send: (method: RpcMethod, data: any) => Promise<any>) {
  const methods: Record<string, any> = Object.create(null)
  for (const method of Object.keys(CONTRACT) as RpcMethod[]) {
    const entry: ContractEntry = CONTRACT[method]
    if (entry.internal) continue
    const service = method.startsWith('services.')
    insert(methods, service ? method.slice(9) : method, (...args: any[]) =>
      send(method, service || entry.positional ? { args } : (args[0] ?? {})),
    )
  }
  return methods
}
