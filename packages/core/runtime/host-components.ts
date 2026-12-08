import { defineComponent, getCurrentInstance, h, onBeforeUnmount, onMounted, ref, watch, type Component, type PropType } from 'vue'
import { createAmlLyricPlayer } from './aml-lyric-player.js'
import { createLyricAdapter } from './lyric-adapter.js'
import { isRegionActive } from './component-region.js'
import type { BaseRenderer, BackgroundRender } from '@applemusic-like-lyrics/core'
import type { MountedRegion } from '@shiqianjiang/ceru-plugin-sdk'
import type {
  HostAiOption,
  HostAiQuestion,
  HostComponents,
  HostMediaItem,
  HostSongAction,
  HostSongActions,
  HostVisualProps,
  HostVisualizerProps,
} from '@shiqianjiang/ceru-plugin-sdk/view-bridge'
import type { HostAiStatus, HostIconName, JsonValue } from '@shiqianjiang/ceru-plugin-sdk'

const textProps = { title: String, text: String, name: String }
const titleOf = (props: { title?: string; text?: string; name?: string }) =>
  props.title || props.text || props.name || ''
const media = Object as PropType<HostMediaItem>
const itemsProp = { type: Array as PropType<readonly HostMediaItem[]>, default: () => [] }
const platformNames: Readonly<Record<string, string>> = {
  tx: 'QQ音乐',
  kg: '酷狗音乐',
  kw: '酷我音乐',
  wy: '网易云音乐',
  mg: '咪咕音乐',
  local: '本地',
  all: '全部平台',
}
const qualityNames: Readonly<Record<string, string>> = {
  '128k': '标准',
  '320k': '高品质',
  flac: '无损',
  flac24bit: 'Hi-Res',
}
const actionNames = { play: '播放', enqueue: '加入队列', favorite: '收藏', download: '下载' }
const extraActions = ['enqueue', 'favorite', 'download'] as const
function identity(item: HostMediaItem) {
  const ref = item.ref
  return (
    item.key ||
    (ref && JSON.stringify([ref.pluginId, ref.connectionId, ref.providerId, ref.kind, ref.id]))
  )
}
function actionInput(item: HostMediaItem): JsonValue {
  if (typeof item.key === 'string' && item.key) return item.key
  if (!item.ref) throw Error('歌曲缺少可用的引用')
  const { id, providerId, kind, pluginId, connectionId, scope } = item.ref
  return {
    id,
    providerId,
    kind: kind || 'track',
    ...(pluginId ? { pluginId } : {}),
    ...(connectionId ? { connectionId } : {}),
    ...(scope ? { scope } : {}),
  }
}
function duration(value: number | undefined) {
  if (value === undefined || !Number.isFinite(value) || value < 0) return ''
  const seconds = Math.floor(value / 1000)
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}
const visualProps = {
  artwork: { type: String as PropType<string | null>, default: null },
  track: { type: Object as PropType<HostVisualProps['track']>, default: null },
  palette: { type: Object as PropType<HostVisualProps['palette']>, default: undefined },
  playing: { type: Boolean, default: false },
  alt: { type: String, default: '' },
}
const visualStyle = (props: HostVisualProps) => ({
  '--ceru-hc-accent': props.palette?.accent || 'var(--td-brand-color, #47867a)',
  '--ceru-hc-foreground': props.palette?.foreground || 'var(--td-text-color-primary, #fff)',
  '--ceru-hc-background': props.palette?.background || 'var(--td-bg-color-page, #202524)',
}) as Record<string, string>
export interface DesktopComponents { LyricAdapter: Component; SpectrumCanvas: Component; PlayerArtwork: Component }
function createVisualComponents(region?: MountedRegion, desktop?: DesktopComponents) {
  const artwork = (name: 'SquareCover' | 'VinylRecord', mode: 'square' | 'vinyl') => defineComponent({
    name,
    props: visualProps,
    setup(props) {
      if (!desktop?.PlayerArtwork) throw Error(name + ' is not installed by this host')
      return () => h(desktop.PlayerArtwork, { mode, artwork: props.artwork, playing: props.playing && isRegionActive(region),
        alt: props.alt || props.track?.title || '', style: visualStyle(props) })
    },
  })
  const SquareCover = artwork('SquareCover', 'square')
  const VinylRecord = artwork('VinylRecord', 'vinyl')
  const ShaderBackground = defineComponent({
    name: 'ShaderBackground',
    props: visualProps,
    setup(props) {
      const host = ref<HTMLElement>()
      watch([host, () => props.artwork], ([element, artwork], _, cleanup) => {
        if (!element || !artwork || !/^data:image\/(png|jpeg|webp);base64,/i.test(artwork)) return
        let closed = false, loading = false
        let renderer: BackgroundRender<BaseRenderer> | undefined
        const motion = matchMedia('(prefers-reduced-motion: reduce)')
        function sync() {
          if (!renderer || loading || closed) return
          if (!document.hidden && isRegionActive(region) && props.playing && !motion.matches) renderer.resume()
          else renderer.pause()
        }
        const stop = watch([() => props.playing, () => isRegionActive(region)], sync)
        motion.addEventListener('change', sync)
        document.addEventListener('visibilitychange', sync)
        cleanup(() => {
          closed = true; stop(); motion.removeEventListener('change', sync); document.removeEventListener('visibilitychange', sync)
          renderer?.pause(); renderer?.getElement().remove()
          if (!loading) renderer?.dispose()
        })
        void (async () => {
          try {
            const { BackgroundRender, MeshGradientRenderer } = await import('@applemusic-like-lyrics/core')
            if (closed) return
            renderer = BackgroundRender.new(MeshGradientRenderer)
            renderer.setRenderScale(0.5); renderer.setFPS(30); renderer.setFlowSpeed(1)
            loading = true
            const cover = new Image()
            cover.src = artwork
            await cover.decode()
            if (closed) return
            await renderer.setAlbum(cover, false)
            if (!closed) element.append(renderer.getElement())
          } catch {
            renderer?.getElement().remove(); renderer?.dispose(); renderer = undefined
          } finally {
            loading = false
            if (closed) renderer?.dispose(); else sync()
          }
        })()
      }, { flush: 'post' })
      return () => h('div', {
        ref: host,
        class: ['ceru-hc-background', { playing: props.playing }],
        style: {
          ...visualStyle(props),
          ...(props.artwork ? { backgroundImage: `url(${JSON.stringify(props.artwork)})` } : {}),
        },
        role: 'img',
        'aria-label': props.alt || props.track?.title || '播放背景',
      })
    },
  })
  const AudioVisualizer = defineComponent({
    name: 'AudioVisualizer',
    props: {
      ...visualProps,
      spectrum: { type: Object as PropType<HostVisualizerProps['spectrum']>, default: undefined },
      color: { type: String, default: '' },
      barCount: { type: Number, default: 48 },
      height: { type: Number, default: 72 },
    },
    setup(props) {
      if (!desktop?.SpectrumCanvas) throw Error('AudioVisualizer is not installed by this host')
      const view = ref<{ draw(samples: ArrayLike<number>, timestamp?: number, force?: boolean): void }>()
      const update = (time?: number, force = false) => {
        const source = props.spectrum || (region && 'spectrum' in region.props ? region.props.spectrum : undefined)
        view.value?.draw(source ?? [], time, force)
      }
      let stop: (() => void) | undefined
      onMounted(() => { update(undefined, true); stop = region?.onFrame(update) })
      onBeforeUnmount(() => stop?.())
      watch(() => props.spectrum, () => update(undefined, true), { flush: 'post' })
      return () => h(desktop.SpectrumCanvas, {
        ref: view, barCount: Math.max(4, Math.min(128, Math.round(props.barCount))), height: Math.max(24, props.height),
        color: props.color || props.palette?.accent || 'var(--td-brand-color, #47867a)',
        class: ['ceru-hc-visualizer', { playing: props.playing }],
      })
    },
  })
  return { SquareCover, VinylRecord, ShaderBackground, AudioVisualizer }
}
export function createHostComponents(
  iconUrl: (name: HostIconName) => string,
  invoke: (action: string, input: JsonValue) => Promise<unknown>,
  region?: MountedRegion,
  desktop?: DesktopComponents,
): HostComponents {
  const glyph = (name: HostIconName) => {
    const src = iconUrl(name)
    return src ? h('img', { class: 'ceru-hc-icon', src, alt: '', draggable: false }) : undefined
  }
  const PageHeader = defineComponent({
    name: 'PageHeader',
    props: { ...textProps, description: String },
    setup(props, { slots }) {
      return () =>
        h('header', { class: 'ceru-hc-header' }, [
          h('div', [
            h('h2', slots.default?.() ?? titleOf(props)),
            props.description && h('p', props.description),
          ]),
          slots.actions?.(),
        ])
    },
  })
  const EmptyState = defineComponent({
    name: 'EmptyState',
    props: { ...textProps, description: String },
    setup(props, { slots }) {
      return () =>
        h('div', { class: 'ceru-hc-state', role: 'status' }, [
          glyph('music-note'),
          h('strong', slots.default?.() ?? (titleOf(props) || '暂无内容')),
          props.description && h('p', props.description),
          slots.actions?.(),
        ])
    },
  })
  const LoadingState = defineComponent({
    name: 'LoadingState',
    props: textProps,
    setup(props, { slots }) {
      return () =>
        h('div', { class: 'ceru-hc-state', role: 'status', 'aria-live': 'polite' }, [
          h('span', { class: 'ceru-hc-spinner', 'aria-hidden': true }),
          h('span', slots.default?.() ?? (titleOf(props) || '加载中…')),
        ])
    },
  })
  const QualityBadge = defineComponent({
    name: 'QualityBadge',
    props: { ...textProps, quality: String },
    setup(props, { slots }) {
      return () => {
        const value = props.quality || titleOf(props)
        return h(
          'span',
          { class: 'ceru-hc-quality', title: value },
          slots.default?.() ?? (Object.hasOwn(qualityNames, value) ? qualityNames[value] : value),
        )
      }
    },
  })
  const SourceIcon = defineComponent({
    name: 'SourceIcon',
    props: { ...textProps, source: String },
    setup(props, { slots }) {
      return () => {
        const source = props.source || props.name || '',
          known = Object.hasOwn(platformNames, source)
        const label =
          props.title || props.text || (known ? platformNames[source] : source || '音源')
        return h('span', { class: 'ceru-hc-source', title: label }, [
          (known && glyph(('platform.' + source) as HostIconName)) || glyph('music-note'),
          h('span', slots.default?.() ?? label),
        ])
      }
    },
  })
  const PlaylistCard = defineComponent({
    name: 'PlaylistCard',
    props: { ...textProps, item: media },
    emits: ['open'],
    setup(props, { slots, emit }) {
      const instance = getCurrentInstance()
      return () => {
        const item = props.item,
          title = item?.title || titleOf(props) || '未命名歌单',
          open = !!item && !!instance?.vnode.props?.onOpen
        return h('article', { class: 'ceru-hc-card' }, [
          h('div', { class: 'ceru-hc-cover' }, slots.cover?.() ?? [glyph('library')]),
          h('div', { class: 'ceru-hc-copy' }, [
            open
              ? h(
                  'button',
                  { type: 'button', class: 'ceru-hc-title', onClick: () => emit('open', item) },
                  slots.default?.() ?? title,
                )
              : h('strong', slots.default?.() ?? title),
            h(
              'small',
              [
                item?.playlist?.author || item?.subtitle,
                Number.isFinite(item?.playlist?.trackCount)
                  ? item!.playlist!.trackCount + ' 首'
                  : null,
              ]
                .filter(Boolean)
                .join(' · '),
            ),
          ]),
        ])
      }
    },
  })
  const PlaylistGrid = defineComponent({
    name: 'PlaylistGrid',
    props: { ...textProps, items: itemsProp },
    emits: ['open'],
    setup(props, { slots, emit }) {
      const instance = getCurrentInstance()
      return () =>
        h(
          'section',
          { 'aria-label': titleOf(props) || '歌单', class: 'ceru-hc-grid' },
          slots.default?.() ??
            (props.items.length
              ? props.items.map((item, index) =>
                  h(PlaylistCard, {
                    key: identity(item) ?? index,
                    item,
                    ...(instance?.vnode.props?.onOpen ? { onOpen: () => emit('open', item) } : {}),
                  }),
                )
              : titleOf(props)),
        )
    },
  })
  const SongList = defineComponent({
    name: 'SongList',
    props: { items: itemsProp, actions: Object as PropType<HostSongActions>, label: String },
    emits: ['play'],
    setup(props, { emit }) {
      const error = ref(''),
        notice = ref(''),
        pending = ref(false),
        instance = getCurrentInstance()
      async function run(action: HostSongAction, item: HostMediaItem) {
        if (pending.value) return
        error.value = ''
        notice.value = ''
        const declared = props.actions?.[action]
        if (!declared) {
          if (action === 'play') emit('play', item)
          return
        }
        pending.value = true
        try {
          await invoke(declared, actionInput(item))
          if (action !== 'play') notice.value = actionNames[action] + '：' + item.title
        } catch (reason) {
          error.value = reason instanceof Error ? reason.message : String(reason)
        } finally {
          pending.value = false
        }
      }
      function closeMenu(element: HTMLElement) {
        const details = element.closest('details')
        if (!details) return
        details.open = false
        details.querySelector('summary')?.focus()
      }
      return () =>
        h('div', { class: 'ceru-hc-library' }, [
          h(
            'ul',
            { 'aria-label': props.label || '歌曲列表' },
            props.items.map((item, index) => {
              const time = duration(item.durationMs ?? item.metadata?.durationMs),
                source = item.source || item.ref?.providerId,
                quality = item.metadata?.qualities?.[0]
              const menu = extraActions.filter((action) => props.actions?.[action]),
                playable =
                  item.playable !== false &&
                  !!(props.actions?.play || instance?.vnode.props?.onPlay)
              return h('li', { key: identity(item) ?? index }, [
                h('div', { class: 'ceru-hc-copy' }, [
                  playable
                    ? h(
                        'button',
                        {
                          type: 'button',
                          class: 'ceru-hc-title',
                          disabled: pending.value,
                          onClick: () => run('play', item),
                        },
                        item.title,
                      )
                    : h('strong', item.title),
                  h('small', [
                    item.metadata?.artists?.join('、') || item.subtitle,
                    source && h(SourceIcon, { source }),
                    quality && h(QualityBadge, { quality }),
                  ]),
                ]),
                time && h('span', { class: 'ceru-hc-duration' }, time),
                menu.length
                  ? h(
                      'details',
                      {
                        class: 'ceru-hc-menu',
                        onKeydown: (event: KeyboardEvent) => {
                          if (event.key === 'Escape') {
                            event.stopPropagation()
                            closeMenu(event.currentTarget as HTMLElement)
                          }
                        },
                      },
                      [
                        h('summary', { 'aria-label': item.title + '的操作' }, '更多'),
                        h(
                          'div',
                          menu.map((action) =>
                            h(
                              'button',
                              {
                                type: 'button',
                                disabled: pending.value,
                                onClick: (event: MouseEvent) => {
                                  closeMenu(event.currentTarget as HTMLElement)
                                  void run(action, item)
                                },
                              },
                              actionNames[action],
                            ),
                          ),
                        ),
                      ],
                    )
                  : null,
              ])
            }),
          ),
          error.value && h('p', { role: 'alert' }, error.value),
          notice.value && h('p', { role: 'status' }, notice.value),
        ])
    },
  })
  return Object.freeze({
    AmlLyricPlayer: createAmlLyricPlayer(region),
    LyricAdapter: createLyricAdapter(region, desktop?.LyricAdapter),
    ...createVisualComponents(region, desktop),
    ...createAiWidgets(invoke),
    SongList,
    PlaylistCard,
    PlaylistGrid,
    QualityBadge,
    SourceIcon,
    PageHeader,
    EmptyState,
    LoadingState,
  })
}

function normalizeAiOption(item: string | HostAiOption): HostAiOption {
  return typeof item === 'string' ? { label: item, value: item } : item
}

function renderSafeMarkdownNodes(rawText: string, streaming: boolean) {
  const lines = String(rawText || '').split(/\r?\n/)
  const blocks: ReturnType<typeof h>[] = []
  let listItems: string[] = []
  let codeLines: string[] | null = null

  const inlineNodes = (line: string) => {
    const tokens = line.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).filter(Boolean)
    return tokens.map((tok, i) => {
      if (tok.startsWith('`') && tok.endsWith('`') && tok.length >= 2) {
        return h('code', { key: i, class: 'ceru-hc-ai-code' }, tok.slice(1, -1))
      }
      if (tok.startsWith('**') && tok.endsWith('**') && tok.length >= 4) {
        return h('strong', { key: i }, tok.slice(2, -2))
      }
      return tok
    })
  }

  const flushList = () => {
    if (!listItems.length) return
    blocks.push(
      h(
        'ul',
        { class: 'ceru-hc-ai-list' },
        listItems.map((item, idx) => h('li', { key: idx }, inlineNodes(item))),
      ),
    )
    listItems = []
  }

  for (const line of lines) {
    if (line.trimStart().startsWith('```')) {
      flushList()
      if (codeLines === null) {
        codeLines = []
      } else {
        blocks.push(h('pre', { class: 'ceru-hc-ai-pre' }, [h('code', codeLines.join('\n'))]))
        codeLines = null
      }
      continue
    }
    if (codeLines !== null) {
      codeLines.push(line)
      continue
    }
    const trimmed = line.trim()
    if (!trimmed) {
      flushList()
      continue
    }
    const bullet = trimmed.match(/^(?:[-*•]|\d+\.)\s+(.+)$/)
    if (bullet) {
      listItems.push(bullet[1])
      continue
    }
    flushList()
    const heading = trimmed.match(/^(#{1,4})\s+(.+)$/)
    if (heading) {
      const tag = heading[1].length <= 2 ? 'h4' : 'h5'
      blocks.push(h(tag, { class: 'ceru-hc-ai-heading' }, inlineNodes(heading[2])))
    } else if (trimmed.startsWith('>')) {
      blocks.push(
        h('blockquote', { class: 'ceru-hc-ai-quote' }, inlineNodes(trimmed.replace(/^>\s?/, ''))),
      )
    } else {
      blocks.push(h('p', { class: 'ceru-hc-ai-p' }, inlineNodes(line)))
    }
  }
  flushList()
  if (codeLines !== null) {
    blocks.push(h('pre', { class: 'ceru-hc-ai-pre' }, [h('code', codeLines.join('\n'))]))
  }
  if (streaming) {
    blocks.push(h('span', { class: 'ceru-hc-ai-caret', 'aria-hidden': 'true' }))
  }
  return blocks
}

function createAiWidgets(invoke: (action: string, input: JsonValue) => Promise<unknown>) {
  const stateLabels: Readonly<Record<string, string>> = {
    ready: '已就绪',
    disabled: '未启用宿主 AI',
    missing_api_key: '未填写 API Key',
    missing_base_url: '未填写接口地址',
    missing_model: '未填写模型名称',
  }
  const deploymentLabels: Readonly<Record<string, string>> = {
    cloud: '云端 API',
    local: '本地模型',
    custom: '自定义端点',
  }

  const AiStatusBanner = defineComponent({
    name: 'AiStatusBanner',
    props: {
      status: { type: Object as PropType<HostAiStatus | null>, default: null },
      compact: { type: Boolean, default: false },
      configureText: { type: String, default: '配置宿主 AI' },
      configureAction: { type: String, default: '' },
    },
    emits: ['configure'],
    setup(props, { emit }) {
      const triggerConfigure = () => {
        emit('configure')
        if (props.configureAction) void invoke(props.configureAction, null)
      }
      return () => {
        const st = props.status
        if (!st) {
          return h('div', { class: ['ceru-hc-ai-banner', { 'is-compact': props.compact }] }, [
            h('span', { class: 'ceru-hc-ai-dot' }),
            h('span', '正在检测宿主 AI 状态…'),
          ])
        }
        const ready = st.configured && st.state === 'ready'
        const typeTag = [
          st.providerLabel || st.provider,
          st.model,
          deploymentLabels[st.deployment] || '',
        ]
          .filter(Boolean)
          .join(' · ')
        const stateText = stateLabels[st.state] || (ready ? '已就绪' : '未就绪')
        return h(
          'div',
          {
            class: [
              'ceru-hc-ai-banner',
              ready ? 'is-ready' : 'is-warn',
              { 'is-compact': props.compact },
            ],
            role: 'status',
          },
          [
            h('div', { class: 'ceru-hc-ai-banner-main' }, [
              h('span', { class: ['ceru-hc-ai-dot', ready ? 'is-ready' : 'is-warn'] }),
              h('div', { class: 'ceru-hc-ai-banner-copy' }, [
                h('strong', ready ? `宿主 AI 已就绪 · ${typeTag}` : `宿主 AI ${stateText}`),
                !props.compact &&
                  h(
                    'small',
                    ready
                      ? `协议类型：${st.protocol}（${st.billingMode === 'free_local' ? '本地离线免计费' : '按量计费接口'}）`
                      : st.reason || `当前选择：${typeTag || '未配置'}`,
                  ),
              ]),
            ]),
            !ready &&
              h(
                'button',
                { type: 'button', class: 'ceru-hc-ai-btn is-primary', onClick: triggerConfigure },
                props.configureText,
              ),
          ],
        )
      }
    },
  })

  const AiPromptInput = defineComponent({
    name: 'AiPromptInput',
    props: {
      modelValue: { type: String, default: '' },
      placeholder: { type: String, default: '输入你的问题或指令，按 Enter 发送…' },
      suggestions: { type: Array as PropType<readonly string[]>, default: () => [] },
      loading: { type: Boolean, default: false },
      disabled: { type: Boolean, default: false },
      submitText: { type: String, default: '发送' },
      action: { type: String, default: '' },
    },
    emits: ['update:modelValue', 'submit', 'stop'],
    setup(props, { emit }) {
      const localDraft = ref(props.modelValue || '')
      watch(
        () => props.modelValue,
        (next) => {
          if (next !== undefined && next !== localDraft.value) localDraft.value = next
        },
      )
      const updateDraft = (val: string) => {
        localDraft.value = val
        emit('update:modelValue', val)
      }
      const submit = (override?: string) => {
        if (props.disabled || props.loading) return
        const text = (override ?? localDraft.value).trim()
        if (!text) return
        emit('submit', text)
        if (props.action) void invoke(props.action, text)
        if (override === undefined) updateDraft('')
      }
      return () =>
        h('div', { class: 'ceru-hc-ai-composer' }, [
          props.suggestions.length > 0 &&
            h(
              'div',
              { class: 'ceru-hc-ai-chips' },
              props.suggestions.map((chip, idx) =>
                h(
                  'button',
                  {
                    key: idx,
                    type: 'button',
                    class: 'ceru-hc-ai-chip',
                    disabled: props.disabled || props.loading,
                    onClick: () => updateDraft(chip),
                  },
                  chip,
                ),
              ),
            ),
          h('div', { class: 'ceru-hc-ai-input-row' }, [
            h('textarea', {
              class: 'ceru-hc-ai-textarea',
              rows: 2,
              value: localDraft.value,
              placeholder: props.placeholder,
              disabled: props.disabled,
              onInput: (e: Event) => updateDraft((e.target as HTMLTextAreaElement).value),
              onKeydown: (e: KeyboardEvent) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
                  e.preventDefault()
                  submit()
                }
              },
            }),
            props.loading
              ? h(
                  'button',
                  {
                    type: 'button',
                    class: 'ceru-hc-ai-btn is-danger',
                    onClick: () => emit('stop'),
                  },
                  '停止',
                )
              : h(
                  'button',
                  {
                    type: 'button',
                    class: 'ceru-hc-ai-btn is-primary',
                    disabled: props.disabled || !localDraft.value.trim(),
                    onClick: () => submit(),
                  },
                  props.submitText,
                ),
          ]),
        ])
    },
  })

  const AiQuestionCard = defineComponent({
    name: 'AiQuestionCard',
    props: {
      title: { type: String, default: '请补充你的定制偏好' },
      description: { type: String, default: '' },
      questions: { type: Array as PropType<readonly HostAiQuestion[]>, default: () => [] },
      submitText: { type: String, default: '确认提交' },
      skipText: { type: String, default: '跳过' },
      allowSkip: { type: Boolean, default: true },
      disabled: { type: Boolean, default: false },
      action: { type: String, default: '' },
    },
    emits: ['submit', 'skip'],
    setup(props, { emit }) {
      const selections = ref<Record<string, string[]>>({})
      const customInputs = ref<Record<string, string>>({})

      const toggleChoice = (q: HostAiQuestion, value: string) => {
        if (props.disabled) return
        const current = selections.value[q.id] ?? []
        if (q.multiple) {
          selections.value = {
            ...selections.value,
            [q.id]: current.includes(value)
              ? current.filter((v) => v !== value)
              : [...current, value],
          }
        } else {
          selections.value = {
            ...selections.value,
            [q.id]: current[0] === value ? [] : [value],
          }
        }
      }

      const collectAnswers = (): Record<string, string | string[]> => {
        const out: Record<string, string | string[]> = {}
        for (const q of props.questions) {
          const picked = [...(selections.value[q.id] ?? [])]
          const custom = (customInputs.value[q.id] ?? '').trim()
          if (q.multiple) {
            if (custom) picked.push(custom)
            out[q.id] = picked
          } else {
            out[q.id] = custom || picked[0] || ''
          }
        }
        return out
      }

      const handleSubmit = () => {
        if (props.disabled) return
        const answers = collectAnswers()
        emit('submit', answers)
        if (props.action) void invoke(props.action, answers as unknown as JsonValue)
      }

      return () =>
        h('section', { class: 'ceru-hc-ai-qcard' }, [
          h('div', { class: 'ceru-hc-ai-qhead' }, [
            h('strong', props.title),
            props.description && h('p', props.description),
          ]),
          h(
            'div',
            { class: 'ceru-hc-ai-qlist' },
            props.questions.map((q) => {
              const chosen = selections.value[q.id] ?? []
              return h('div', { key: q.id, class: 'ceru-hc-ai-qitem' }, [
                h('div', { class: 'ceru-hc-ai-qtitle' }, [
                  h('span', q.question),
                  q.multiple && h('small', '（可多选）'),
                ]),
                h(
                  'div',
                  { class: 'ceru-hc-ai-chips' },
                  q.options.map((rawOpt) => {
                    const opt = normalizeAiOption(rawOpt)
                    const active = chosen.includes(opt.value)
                    return h(
                      'button',
                      {
                        key: opt.value,
                        type: 'button',
                        class: ['ceru-hc-ai-chip', { 'is-active': active }],
                        title: opt.description || opt.label,
                        disabled: props.disabled,
                        onClick: () => toggleChoice(q, opt.value),
                      },
                      opt.label,
                    )
                  }),
                ),
                q.allowCustom !== false &&
                  h('input', {
                    type: 'text',
                    class: 'ceru-hc-ai-custom-input',
                    value: customInputs.value[q.id] ?? '',
                    placeholder: q.placeholder || '或输入自定义要求（选填）…',
                    disabled: props.disabled,
                    onInput: (e: Event) => {
                      customInputs.value = {
                        ...customInputs.value,
                        [q.id]: (e.target as HTMLInputElement).value,
                      }
                    },
                  }),
              ])
            }),
          ),
          h('div', { class: 'ceru-hc-ai-qactions' }, [
            props.allowSkip &&
              h(
                'button',
                {
                  type: 'button',
                  class: 'ceru-hc-ai-btn',
                  disabled: props.disabled,
                  onClick: () => emit('skip'),
                },
                props.skipText,
              ),
            h(
              'button',
              {
                type: 'button',
                class: 'ceru-hc-ai-btn is-primary',
                disabled: props.disabled,
                onClick: handleSubmit,
              },
              props.submitText,
            ),
          ]),
        ])
    },
  })

  const AiOptionPills = defineComponent({
    name: 'AiOptionPills',
    props: {
      title: { type: String, default: '' },
      options: {
        type: Array as PropType<readonly (string | HostAiOption)[]>,
        default: () => [],
      },
      selected: { type: String, default: '' },
      disabled: { type: Boolean, default: false },
      action: { type: String, default: '' },
    },
    emits: ['select'],
    setup(props, { emit }) {
      const choose = (value: string) => {
        if (props.disabled) return
        emit('select', value)
        if (props.action) void invoke(props.action, value)
      }
      return () =>
        h('div', { class: 'ceru-hc-ai-pills' }, [
          props.title && h('div', { class: 'ceru-hc-ai-pills-title' }, props.title),
          h(
            'div',
            { class: 'ceru-hc-ai-chips' },
            props.options.map((rawOpt) => {
              const opt = normalizeAiOption(rawOpt)
              return h(
                'button',
                {
                  key: opt.value,
                  type: 'button',
                  class: ['ceru-hc-ai-chip', { 'is-active': props.selected === opt.value }],
                  title: opt.description || opt.label,
                  disabled: props.disabled,
                  onClick: () => choose(opt.value),
                },
                opt.label,
              )
            }),
          ),
        ])
    },
  })

  const AiMessageCard = defineComponent({
    name: 'AiMessageCard',
    props: {
      text: { type: String, default: '' },
      title: { type: String, default: '' },
      role: { type: String as PropType<'assistant' | 'user'>, default: 'assistant' },
      model: { type: String, default: '' },
      streaming: { type: Boolean, default: false },
      error: { type: String, default: '' },
      copyable: { type: Boolean, default: true },
    },
    emits: ['copy', 'retry'],
    setup(props, { emit }) {
      const copied = ref(false)
      const instance = getCurrentInstance()
      const handleCopy = async () => {
        if (!props.text) return
        try {
          await navigator.clipboard?.writeText?.(props.text)
          copied.value = true
          setTimeout(() => {
            copied.value = false
          }, 1600)
        } catch {}
        emit('copy', props.text)
      }
      return () =>
        h('article', { class: ['ceru-hc-ai-msg', `is-${props.role}`] }, [
          (props.title || props.model) &&
            h('header', { class: 'ceru-hc-ai-msg-head' }, [
              props.title && h('strong', props.title),
              props.model && h('span', { class: 'ceru-hc-ai-model-tag' }, props.model),
            ]),
          props.error
            ? h('div', { class: 'ceru-hc-ai-error', role: 'alert' }, props.error)
            : h(
                'div',
                { class: 'ceru-hc-ai-prose' },
                renderSafeMarkdownNodes(props.text, props.streaming),
              ),
          props.role === 'assistant' &&
            !props.streaming &&
            (props.copyable || !!instance?.vnode.props?.onRetry) &&
            h('footer', { class: 'ceru-hc-ai-msg-foot' }, [
              props.copyable &&
                props.text &&
                h(
                  'button',
                  { type: 'button', class: 'ceru-hc-ai-linkbtn', onClick: handleCopy },
                  copied.value ? '已复制' : '复制',
                ),
              !!instance?.vnode.props?.onRetry &&
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'ceru-hc-ai-linkbtn',
                    onClick: () => emit('retry'),
                  },
                  '重试',
                ),
            ]),
        ])
    },
  })

  return {
    AiStatusBanner,
    AiPromptInput,
    AiQuestionCard,
    AiOptionPills,
    AiMessageCard,
  }
}
