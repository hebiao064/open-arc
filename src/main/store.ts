import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import {
  SPACE_COLORS,
  type AppState,
  type ArchivedTab,
  type DownloadState,
  type FindState,
  type Settings,
  type Space,
  type SpaceColor,
  type SpaceId,
  type SplitGroup,
  type TabId,
  type TabRecord,
  type TabRuntime,
  type UIState
} from '../shared/types'
import { equalSizes } from '../shared/layout'

const STATE_VERSION = 1
const SAVE_DELAY_MS = 400
const MAX_ARCHIVE = 200

export const DEFAULT_SETTINGS: Settings = {
  searchEngine: 'google',
  searchSuggestions: true,
  archiveAfterHours: 12,
  theme: 'system'
}

export const DEFAULT_UI: UIState = { sidebarWidth: 248, sidebarCollapsed: false }

export interface WindowBounds {
  x?: number
  y?: number
  width: number
  height: number
  maximized: boolean
}

export interface PersistedState {
  version: number
  spaces: Space[]
  activeSpaceId: SpaceId
  favorites: TabId[]
  tabs: Record<TabId, TabRecord>
  splits: Record<string, SplitGroup>
  archive: ArchivedTab[]
  settings: Settings
  ui: UIState
  window: WindowBounds | null
  /** Saved permission decisions, keyed by `${origin} ${permission}`. */
  permissions: Record<string, boolean>
}

export const newId = (): string => randomUUID()

export function makeSpace(name: string, icon: string, color: SpaceColor, profile = 'default'): Space {
  return { id: newId(), name, icon, color, profile, pinned: [], today: [], activeTabId: null }
}

export function makeTab(url: string, title = ''): TabRecord {
  const now = Date.now()
  return {
    id: newId(),
    url,
    title,
    favicon: null,
    customTitle: null,
    pinnedUrl: null,
    splitId: null,
    createdAt: now,
    lastActiveAt: now
  }
}

function emptyRuntime(): TabRuntime {
  return {
    loaded: false,
    loading: false,
    canGoBack: false,
    canGoForward: false,
    audible: false,
    muted: false,
    crashed: false,
    error: null
  }
}

function defaultState(): PersistedState {
  const space = makeSpace('Personal', '🏠', 'blue')
  return {
    version: STATE_VERSION,
    spaces: [space],
    activeSpaceId: space.id,
    favorites: [],
    tabs: {},
    splits: {},
    archive: [],
    settings: { ...DEFAULT_SETTINGS },
    ui: { ...DEFAULT_UI },
    window: null,
    permissions: {}
  }
}

/**
 * Holds the browser state. Mutate `state` directly, then call `commit()` to save it and
 * notify the UI.
 */
export class Store {
  state: PersistedState
  downloads: DownloadState[] = []
  find: FindState | null = null
  fullscreenTabId: TabId | null = null

  private readonly file: string
  private readonly runtime = new Map<TabId, TabRuntime>()
  private readonly listeners = new Set<() => void>()
  private saveTimer: ReturnType<typeof setTimeout> | null = null
  private notifyTimer: ReturnType<typeof setTimeout> | null = null

  constructor(dir: string) {
    this.file = path.join(dir, 'state.json')
    this.state = this.load()
  }

  runtimeOf(tabId: TabId): TabRuntime {
    let runtime = this.runtime.get(tabId)
    if (!runtime) {
      runtime = emptyRuntime()
      this.runtime.set(tabId, runtime)
    }
    return runtime
  }

  resetRuntime(tabId: TabId): void {
    const muted = this.runtime.get(tabId)?.muted ?? false
    this.runtime.set(tabId, { ...emptyRuntime(), muted })
  }

  dropRuntime(tabId: TabId): void {
    this.runtime.delete(tabId)
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Schedules a UI update and, unless `persist` is false, a save to disk. */
  commit(persist = true): void {
    if (persist) this.save()
    if (!this.notifyTimer) {
      this.notifyTimer = setTimeout(() => {
        this.notifyTimer = null
        for (const listener of this.listeners) listener()
      }, 8)
    }
  }

  /** Schedules a save to disk without notifying the UI. */
  save(): void {
    if (!this.saveTimer) this.saveTimer = setTimeout(() => this.flush(), SAVE_DELAY_MS)
  }

  flush(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer)
    this.saveTimer = null
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true })
      const tmp = `${this.file}.tmp`
      fs.writeFileSync(tmp, JSON.stringify(this.state))
      fs.renameSync(tmp, this.file)
    } catch (error) {
      console.error('[store] could not save state', error)
    }
  }

  addArchived(entry: ArchivedTab): void {
    this.state.archive.unshift(entry)
    this.state.archive.splice(MAX_ARCHIVE)
  }

  snapshot(): AppState {
    const { state } = this
    const tabs: AppState['tabs'] = {}
    for (const [id, tab] of Object.entries(state.tabs)) tabs[id] = { ...tab, ...this.runtimeOf(id) }
    return {
      platform: process.platform,
      spaces: state.spaces,
      activeSpaceId: state.activeSpaceId,
      favorites: state.favorites,
      tabs,
      splits: state.splits,
      archive: state.archive,
      settings: state.settings,
      ui: state.ui,
      downloads: this.downloads,
      find: this.find,
      fullscreenTabId: this.fullscreenTabId
    }
  }

  private load(): PersistedState {
    try {
      return sanitize(JSON.parse(fs.readFileSync(this.file, 'utf8')))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        console.error('[store] state file unreadable, starting fresh', error)
        try {
          fs.copyFileSync(this.file, `${this.file}.corrupt-${Date.now()}`)
        } catch {
          // Nothing to keep.
        }
      }
      return defaultState()
    }
  }
}

/** Repairs a loaded state file: drops dangling references, fills in missing fields. */
function sanitize(raw: unknown): PersistedState {
  const base = defaultState()
  if (!raw || typeof raw !== 'object') return base
  const input = raw as Partial<PersistedState>
  if (input.version !== STATE_VERSION) return base

  const tabs: Record<TabId, TabRecord> = {}
  for (const [id, value] of Object.entries(input.tabs ?? {})) {
    if (!value || typeof value.url !== 'string') continue
    tabs[id] = { ...makeTab(value.url), ...value, id }
  }

  const used = new Set<TabId>()
  const claim = (ids: unknown): TabId[] =>
    Array.isArray(ids)
      ? ids.filter((id): id is TabId => {
          if (typeof id !== 'string' || !tabs[id] || used.has(id)) return false
          used.add(id)
          return true
        })
      : []

  const favorites = claim(input.favorites)
  const spaces: Space[] = (Array.isArray(input.spaces) ? input.spaces : [])
    .filter((space) => space && typeof space.id === 'string')
    .map((space) => ({
      id: space.id,
      name: typeof space.name === 'string' && space.name ? space.name : 'Space',
      icon: typeof space.icon === 'string' && space.icon ? space.icon : '✦',
      color: (SPACE_COLORS as readonly string[]).includes(space.color) ? space.color : 'blue',
      profile: typeof space.profile === 'string' && space.profile ? space.profile : 'default',
      pinned: claim(space.pinned),
      today: claim(space.today),
      activeTabId: typeof space.activeTabId === 'string' ? space.activeTabId : null
    }))
  if (spaces.length === 0) spaces.push(base.spaces[0])

  for (const id of Object.keys(tabs)) if (!used.has(id)) delete tabs[id]
  for (const space of spaces) {
    const visible = space.activeTabId !== null && (favorites.includes(space.activeTabId) || space.pinned.includes(space.activeTabId) || space.today.includes(space.activeTabId))
    if (!visible) space.activeTabId = null
  }

  // A split group survives only if at least two of its tabs still point at it.
  const splits: Record<string, SplitGroup> = {}
  for (const [id, group] of Object.entries(input.splits ?? {})) {
    const members = (group?.tabIds ?? []).filter((tabId) => tabs[tabId]?.splitId === id && !favorites.includes(tabId))
    if (members.length < 2) continue
    const sizes = Array.isArray(group.sizes) && group.sizes.length === members.length ? group.sizes : equalSizes(members.length)
    splits[id] = { id, tabIds: members, sizes }
  }
  for (const tab of Object.values(tabs)) {
    if (tab.splitId && !splits[tab.splitId]?.tabIds.includes(tab.id)) tab.splitId = null
  }

  return {
    version: STATE_VERSION,
    spaces,
    activeSpaceId: spaces.some((space) => space.id === input.activeSpaceId) ? input.activeSpaceId! : spaces[0].id,
    favorites,
    tabs,
    splits,
    archive: Array.isArray(input.archive) ? input.archive.slice(0, MAX_ARCHIVE) : [],
    settings: { ...DEFAULT_SETTINGS, ...input.settings },
    ui: { ...DEFAULT_UI, ...input.ui },
    window: input.window ?? null,
    permissions: input.permissions && typeof input.permissions === 'object' ? input.permissions : {}
  }
}
