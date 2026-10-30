export type TabId = string
export type SpaceId = string

export const SPACE_COLORS = ['blue', 'purple', 'pink', 'red', 'orange', 'yellow', 'green', 'teal', 'gray'] as const
export type SpaceColor = (typeof SPACE_COLORS)[number]

export interface Space {
  id: SpaceId
  name: string
  icon: string
  color: SpaceColor
  /** Session profile. Spaces on 'default' share cookies with each other and with favorites. */
  profile: string
  pinned: TabId[]
  /** Unpinned tabs, newest first. They are archived automatically after a while. */
  today: TabId[]
  activeTabId: TabId | null
}

/** The part of a tab that is saved to disk. */
export interface TabRecord {
  id: TabId
  url: string
  title: string
  favicon: string | null
  /** Name the user gave a pinned tab or favorite. */
  customTitle: string | null
  /** URL a pinned tab or favorite returns to when reset or unloaded. */
  pinnedUrl: string | null
  splitId: string | null
  createdAt: number
  lastActiveAt: number
}

/** Live state of a tab's web contents. Never saved. */
export interface TabRuntime {
  loaded: boolean
  loading: boolean
  canGoBack: boolean
  canGoForward: boolean
  audible: boolean
  muted: boolean
  crashed: boolean
  /** Set while the tab shows the error page for a failed load. */
  error: { url: string; code: number; description: string } | null
}

export type TabState = TabRecord & TabRuntime

export interface SplitGroup {
  id: string
  tabIds: TabId[]
  /** Relative pane widths, same order as tabIds. */
  sizes: number[]
}

export interface ArchivedTab {
  id: string
  url: string
  title: string
  favicon: string | null
  spaceId: SpaceId
  archivedAt: number
}

export type SearchEngineId = 'google' | 'duckduckgo' | 'bing' | 'brave' | 'kagi' | 'ecosia'

export interface Settings {
  searchEngine: SearchEngineId
  searchSuggestions: boolean
  /** Hours of inactivity before a Today tab is archived. 0 turns archiving off. */
  archiveAfterHours: number
  theme: 'system' | 'light' | 'dark'
}

export interface UIState {
  sidebarWidth: number
  sidebarCollapsed: boolean
}

export interface DownloadState {
  id: string
  filename: string
  path: string
  url: string
  receivedBytes: number
  totalBytes: number
  state: 'progressing' | 'completed' | 'cancelled' | 'interrupted'
  startedAt: number
}

export interface FindState {
  tabId: TabId
  matches: number
  activeMatch: number
}

export interface AppState {
  platform: string
  spaces: Space[]
  activeSpaceId: SpaceId
  favorites: TabId[]
  tabs: Record<TabId, TabState>
  splits: Record<string, SplitGroup>
  archive: ArchivedTab[]
  settings: Settings
  ui: UIState
  downloads: DownloadState[]
  find: FindState | null
  fullscreenTabId: TabId | null
}

export interface HistoryEntry {
  url: string
  title: string
  visitCount: number
  lastVisitAt: number
}

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface Insets {
  top: number
  right: number
  bottom: number
  left: number
}

/** Where the UI wants web pages drawn, reported by the renderer. */
export interface Viewport {
  /** Distance from each window edge to the area that holds the visible tabs. */
  insets: Insets
  /** True while an overlay (command bar, dialog, floating sidebar) covers the page. */
  hidden: boolean
  /** macOS window buttons, hidden while the sidebar is collapsed. */
  trafficLights: boolean
}

export interface PaneCapture {
  tabId: TabId
  dataUrl: string
}

export type TabSection = 'favorites' | 'pinned' | 'today'

export interface MoveTarget {
  section: TabSection
  /** Destination space for pinned and today. Defaults to the tab's own space. */
  spaceId?: SpaceId
  /** Insert before this tab; null or missing appends. */
  beforeId?: TabId | null
}

export type CommandBarMode = 'new' | 'current' | 'split'

export type Action =
  | { type: 'tab/new'; url: string; background?: boolean; split?: boolean; target?: MoveTarget }
  | { type: 'tab/activate'; tabId: TabId }
  | { type: 'tab/close'; tabId: TabId }
  | { type: 'tab/navigate'; tabId: TabId; url: string }
  | { type: 'tab/back' | 'tab/forward' | 'tab/reload' | 'tab/stop'; tabId: TabId }
  | { type: 'tab/move'; tabId: TabId; target: MoveTarget }
  | {
      type:
        | 'tab/pin'
        | 'tab/unpin'
        | 'tab/favorite'
        | 'tab/unfavorite'
        | 'tab/duplicate'
        | 'tab/unload'
        | 'tab/resetPinned'
        | 'tab/toggleMute'
        | 'tab/copyUrl'
        | 'tab/splitWithActive'
        | 'tab/devtools'
        | 'tab/delete'
      tabId: TabId
    }
  | { type: 'tab/rename'; tabId: TabId; title: string | null }
  | { type: 'split/separate'; splitId: string }
  | { type: 'split/resize'; splitId: string; sizes: number[] }
  | { type: 'space/activate'; spaceId: SpaceId }
  | { type: 'space/create'; name: string; icon: string; color: SpaceColor; isolated: boolean }
  | { type: 'space/update'; spaceId: SpaceId; name?: string; icon?: string; color?: SpaceColor }
  | { type: 'space/delete'; spaceId: SpaceId }
  | { type: 'space/clearToday'; spaceId: SpaceId }
  | { type: 'archive/restore'; id: string }
  | { type: 'archive/clear' }
  | { type: 'history/clear' }
  | { type: 'settings/update'; patch: Partial<Settings> }
  | { type: 'ui/update'; patch: Partial<UIState> }
  | { type: 'download/open' | 'download/reveal' | 'download/cancel'; id: string }
  | { type: 'downloads/clear' }
  | { type: 'reopenClosed' }

/** Commands the main process (menus, shortcuts) sends to the UI. */
export type UICommand =
  | { type: 'command-bar'; mode: CommandBarMode }
  | { type: 'find'; action: 'open' | 'next' | 'previous' }
  | { type: 'dialog'; dialog: 'new-space' | 'settings' | 'archive' }
  | { type: 'toast'; message: string }

export interface MenuItemSpec {
  id?: string
  label?: string
  type?: 'normal' | 'separator' | 'checkbox'
  checked?: boolean
  enabled?: boolean
  submenu?: MenuItemSpec[]
}
