import {
  app,
  clipboard,
  nativeTheme,
  session,
  type BrowserWindow,
  type ContextMenuParams,
  type HandlerDetails,
  type Result,
  type Session,
  type WebContents,
  type WindowOpenHandlerResponse
} from 'electron'
import { MAX_SPLIT_PANES, equalSizes, visiblePanes, type PaneSet } from '../shared/layout'
import { SEARCH_ENGINES, searchUrl } from '../shared/search'
import {
  SPACE_COLORS,
  type Action,
  type MoveTarget,
  type Settings,
  type Space,
  type SpaceColor,
  type SpaceId,
  type SplitGroup,
  type TabId,
  type TabRecord,
  type TabSection,
  type UICommand,
  type UIState
} from '../shared/types'
import { cancelDownload, clearDownloads, installDownloads, openDownload, revealDownload } from './downloads'
import { History } from './history'
import { showPageMenu } from './page-menu'
import { installPermissions } from './permissions'
import { Store, makeSpace, makeTab, newId } from './store'
import { TabViews, type SavedNavigation, type TabHost } from './tabs'
import { AppWindow } from './window'

const MAX_CLOSED = 50
const SIDEBAR_MIN = 180
const SIDEBAR_MAX = 420

interface Location {
  section: TabSection
  /** Null for favorites, which belong to every space. */
  space: Space | null
  list: TabId[]
}

interface ClosedTab {
  record: TabRecord
  spaceId: SpaceId
  index: number
  archivedId: string | null
  navigation?: SavedNavigation
}

interface NewTabOptions {
  background?: boolean
  split?: boolean
  target?: MoveTarget
  spaceId?: SpaceId
  title?: string
  favicon?: string | null
  navigation?: SavedNavigation
}

const normalize = (sizes: number[]) => {
  const total = sizes.reduce((sum, size) => sum + size, 0) || 1
  return sizes.map((size) => size / total)
}

export class Browser implements TabHost {
  readonly store: Store
  readonly history: History
  readonly views: TabViews
  window: AppWindow | null = null

  private readonly closed: ClosedTab[] = []
  private readonly configured = new WeakSet<Session>()

  constructor() {
    const dir = app.getPath('userData')
    this.store = new Store(dir)
    this.history = new History(dir)
    this.views = new TabViews(this.store, this)
    nativeTheme.themeSource = this.state.settings.theme
    this.store.subscribe(() => this.window?.sendState(this.store.snapshot()))
    setInterval(() => this.archiveStaleTabs(), 60_000)
  }

  get state() {
    return this.store.state
  }

  openWindow(): AppWindow {
    if (this.window) {
      this.window.win.focus()
      return this.window
    }
    this.configureSession(session.defaultSession)
    const window = new AppWindow(this)
    this.window = window
    window.win.on('closed', () => {
      this.views.destroyAll()
      this.store.fullscreenTabId = null
      this.store.find = null
      this.window = null
    })
    return window
  }

  // ---------------------------------------------------------------------------------------------
  // Queries

  spaceById(id: SpaceId | undefined): Space | undefined {
    return id ? this.state.spaces.find((space) => space.id === id) : undefined
  }

  activeSpace(): Space {
    return this.spaceById(this.state.activeSpaceId) ?? this.state.spaces[0]
  }

  activeTabId(): TabId | null {
    return this.activeSpace().activeTabId
  }

  visiblePanes(): PaneSet {
    return visiblePanes(this.activeTabId(), this.state.tabs, this.state.splits)
  }

  locate(tabId: TabId): Location | null {
    if (this.state.favorites.includes(tabId)) return { section: 'favorites', space: null, list: this.state.favorites }
    for (const space of this.state.spaces) {
      if (space.pinned.includes(tabId)) return { section: 'pinned', space, list: space.pinned }
      if (space.today.includes(tabId)) return { section: 'today', space, list: space.today }
    }
    return null
  }

  /** Tabs in sidebar order: favorites, then pinned, then today. */
  private order(space = this.activeSpace()): TabId[] {
    return [...this.state.favorites, ...space.pinned, ...space.today]
  }

  private currentUrl(tabId: TabId): string {
    return this.store.runtimeOf(tabId).error?.url ?? this.state.tabs[tabId]?.url ?? ''
  }

  // ---------------------------------------------------------------------------------------------
  // Actions from the UI

  dispatch(action: Action): void {
    switch (action.type) {
      case 'tab/new':
        this.newTab(action.url, { background: action.background, split: action.split, target: action.target })
        break
      case 'tab/activate':
        this.activateTab(action.tabId)
        break
      case 'tab/close':
        this.closeTab(action.tabId)
        break
      case 'tab/navigate':
        this.navigate(action.tabId, action.url)
        break
      case 'tab/back':
        this.goBack(action.tabId)
        break
      case 'tab/forward':
        this.goForward(action.tabId)
        break
      case 'tab/reload':
        this.reload(action.tabId)
        break
      case 'tab/stop':
        this.views.webContents(action.tabId)?.stop()
        break
      case 'tab/move':
        this.moveTab(action.tabId, action.target)
        break
      case 'tab/pin':
        this.pin(action.tabId)
        break
      case 'tab/unpin':
      case 'tab/unfavorite':
        this.unpin(action.tabId)
        break
      case 'tab/favorite':
        this.moveTab(action.tabId, { section: 'favorites' })
        break
      case 'tab/duplicate':
        this.duplicate(action.tabId)
        break
      case 'tab/unload':
        this.unloadTab(action.tabId)
        break
      case 'tab/resetPinned':
        this.resetPinned(action.tabId)
        break
      case 'tab/toggleMute':
        this.toggleMute(action.tabId)
        break
      case 'tab/copyUrl':
        this.copyUrl(action.tabId)
        break
      case 'tab/splitWithActive':
        this.splitWithActive(action.tabId)
        break
      case 'tab/devtools':
        this.views.webContents(action.tabId)?.openDevTools({ mode: 'detach' })
        break
      case 'tab/delete':
        this.deleteTab(action.tabId)
        break
      case 'tab/rename':
        this.rename(action.tabId, action.title)
        break
      case 'split/separate':
        this.separateSplit(action.splitId)
        break
      case 'split/resize':
        this.resizeSplit(action.splitId, action.sizes)
        break
      case 'space/activate':
        this.activateSpace(action.spaceId)
        break
      case 'space/create':
        this.createSpace(action.name, action.icon, action.color, action.isolated)
        break
      case 'space/update':
        this.updateSpace(action.spaceId, action)
        break
      case 'space/delete':
        this.deleteSpace(action.spaceId)
        break
      case 'space/clearToday':
        this.clearToday(action.spaceId)
        break
      case 'archive/restore':
        this.restoreArchived(action.id)
        break
      case 'archive/clear':
        this.state.archive = []
        this.store.commit()
        break
      case 'history/clear':
        this.history.clear()
        this.toast('Cleared browsing history')
        break
      case 'settings/update':
        this.updateSettings(action.patch)
        break
      case 'ui/update':
        this.updateUI(action.patch)
        break
      case 'download/open':
        openDownload(this.store, action.id)
        break
      case 'download/reveal':
        revealDownload(this.store, action.id)
        break
      case 'download/cancel':
        cancelDownload(action.id)
        break
      case 'downloads/clear':
        clearDownloads(this.store)
        break
      case 'reopenClosed':
        this.reopenClosed()
        break
    }
  }

  sendToUI(command: UICommand, focusUI = false): void {
    if (!this.window) return
    if (focusUI) this.window.focusUI()
    this.window.send(command)
  }

  toast(message: string): void {
    this.window?.send({ type: 'toast', message })
  }

  // ---------------------------------------------------------------------------------------------
  // Tabs

  newTab(url: string, options: NewTabOptions = {}): TabId {
    if (options.split) {
      const tabId = this.openInSplit(url)
      if (tabId) return tabId
    }
    const space = this.spaceById(options.target?.spaceId ?? options.spaceId) ?? this.activeSpace()
    const tab = makeTab(url, options.title ?? '')
    tab.favicon = options.favicon ?? null
    this.state.tabs[tab.id] = tab
    space.today.unshift(tab.id)
    if (options.target) this.moveTab(tab.id, { ...options.target, spaceId: space.id })
    if (options.navigation) this.views.ensure(tab.id, options.navigation)
    if (options.background) {
      this.views.ensure(tab.id)
      this.store.commit()
    } else {
      this.activateTab(tab.id)
    }
    return tab.id
  }

  activateTab(tabId: TabId, focus = true): void {
    const tab = this.state.tabs[tabId]
    const location = this.locate(tabId)
    if (!tab || !location) return
    if (location.space && location.space.id !== this.state.activeSpaceId) this.state.activeSpaceId = location.space.id

    const space = this.activeSpace()
    const now = Date.now()
    const previous = space.activeTabId ? this.state.tabs[space.activeTabId] : undefined
    if (previous && previous !== tab) previous.lastActiveAt = now
    tab.lastActiveAt = now
    space.activeTabId = tabId

    if (this.store.find && this.store.find.tabId !== tabId) this.stopFind(false)
    if (focus) this.window?.focusTab(tabId)
    else this.window?.layout()
    this.store.commit()
  }

  /** Today tabs are closed and archived; pinned tabs and favorites only unload. */
  closeTab(tabId: TabId): void {
    const tab = this.state.tabs[tabId]
    const location = this.locate(tabId)
    if (!tab || !location) return
    if (location.section !== 'today' || !location.space) {
      this.leaveSplit(tabId)
      this.unloadTab(tabId, true)
      return
    }
    const previousActive = this.activeTabId()
    this.closed.push({
      record: { ...tab, splitId: null },
      spaceId: location.space.id,
      index: location.list.indexOf(tabId),
      archivedId: this.archive(tab, location.space.id),
      navigation: this.views.savedNavigation(tabId)
    })
    if (this.closed.length > MAX_CLOSED) this.closed.shift()
    this.discard(tabId)
    this.settle(previousActive)
  }

  /** Removes a tab from any section, pinned tabs and favorites included. It goes to the archive. */
  deleteTab(tabId: TabId): void {
    const tab = this.state.tabs[tabId]
    const location = this.locate(tabId)
    if (!tab || !location) return
    const previousActive = this.activeTabId()
    this.archive(tab, (location.space ?? this.activeSpace()).id)
    this.discard(tabId)
    this.settle(previousActive)
  }

  unloadTab(tabId: TabId, resetToPinned = false): void {
    const tab = this.state.tabs[tabId]
    if (!tab) return
    const previousActive = this.activeTabId()
    this.unloadView(tabId)
    if (resetToPinned && tab.pinnedUrl) tab.url = tab.pinnedUrl
    for (const space of this.state.spaces) {
      if (space.activeTabId === tabId) space.activeTabId = this.fallbackTab(space, [tabId])
    }
    this.settle(previousActive)
  }

  navigate(tabId: TabId, url: string): void {
    const tab = this.state.tabs[tabId]
    if (!tab || !url) return
    tab.url = url
    this.store.runtimeOf(tabId).error = null
    // An unloaded tab loads tab.url when it becomes visible.
    this.views.webContents(tabId)?.loadURL(url).catch(() => undefined)
    this.activateTab(tabId)
  }

  goBack(tabId: TabId): void {
    const history = this.views.webContents(tabId)?.navigationHistory
    if (history?.canGoBack()) history.goBack()
  }

  goForward(tabId: TabId): void {
    const history = this.views.webContents(tabId)?.navigationHistory
    if (history?.canGoForward()) history.goForward()
  }

  reload(tabId: TabId, ignoreCache = false): void {
    const webContents = this.views.webContents(tabId)
    if (!webContents) {
      this.activateTab(tabId)
      return
    }
    const { error } = this.store.runtimeOf(tabId)
    if (error) webContents.loadURL(error.url).catch(() => undefined)
    else if (ignoreCache) webContents.reloadIgnoringCache()
    else webContents.reload()
  }

  moveTab(tabId: TabId, target: MoveTarget): void {
    const tab = this.state.tabs[tabId]
    const from = this.locate(tabId)
    if (!tab || !from) return
    const previousActive = this.activeTabId()
    const destSpace = target.section === 'favorites' ? null : (this.spaceById(target.spaceId) ?? from.space ?? this.activeSpace())
    const destList = destSpace ? (target.section === 'pinned' ? destSpace.pinned : destSpace.today) : this.state.favorites

    // A split view moves as a unit, except into favorites, which can't hold one.
    const group = tab.splitId ? this.state.splits[tab.splitId] : undefined
    let moving = group ? [...group.tabIds] : [tabId]
    if (!destSpace && moving.length > 1) {
      this.leaveSplit(tabId)
      moving = [tabId]
    }
    if (target.beforeId && moving.includes(target.beforeId)) return

    for (const id of moving) {
      const location = this.locate(id)
      if (location) location.list.splice(location.list.indexOf(id), 1)
    }
    const index = target.beforeId ? destList.indexOf(target.beforeId) : -1
    destList.splice(index < 0 ? destList.length : index, 0, ...moving)

    const profileChanged = (from.space?.profile ?? 'default') !== (destSpace?.profile ?? 'default')
    for (const id of moving) {
      const moved = this.state.tabs[id]
      moved.pinnedUrl = target.section === 'today' ? null : (moved.pinnedUrl ?? this.currentUrl(id))
      // Contents can't change session, so the tab reloads in its new profile.
      if (profileChanged) this.unloadView(id)
    }
    if (destSpace && destSpace !== from.space) destSpace.activeTabId = tabId
    this.settle(previousActive)
  }

  pin(tabId: TabId): void {
    const location = this.locate(tabId)
    if (!location || location.section === 'pinned') return
    this.moveTab(tabId, { section: 'pinned', spaceId: (location.space ?? this.activeSpace()).id })
  }

  /** Moves a pinned tab or favorite to the top of Today. */
  unpin(tabId: TabId): void {
    const location = this.locate(tabId)
    if (!location || location.section === 'today') return
    const space = location.space ?? this.activeSpace()
    this.moveTab(tabId, { section: 'today', spaceId: space.id, beforeId: space.today[0] ?? null })
  }

  togglePin(tabId: TabId): void {
    if (this.locate(tabId)?.section === 'today') this.pin(tabId)
    else this.unpin(tabId)
  }

  duplicate(tabId: TabId): void {
    const tab = this.state.tabs[tabId]
    if (!tab) return
    const space = this.locate(tabId)?.space ?? this.activeSpace()
    this.newTab(this.currentUrl(tabId), {
      spaceId: space.id,
      title: tab.title,
      favicon: tab.favicon,
      navigation: this.views.savedNavigation(tabId)
    })
  }

  copyUrl(tabId = this.activeTabId()): void {
    const url = tabId ? this.currentUrl(tabId) : ''
    if (!url) return
    clipboard.writeText(url)
    this.toast('Copied URL to clipboard')
  }

  rename(tabId: TabId, title: string | null): void {
    const tab = this.state.tabs[tabId]
    if (!tab) return
    tab.customTitle = title?.trim() || null
    this.store.commit()
  }

  resetPinned(tabId: TabId): void {
    const tab = this.state.tabs[tabId]
    if (tab?.pinnedUrl) this.navigate(tabId, tab.pinnedUrl)
  }

  toggleMute(tabId: TabId): void {
    const runtime = this.store.runtimeOf(tabId)
    runtime.muted = !runtime.muted
    this.views.webContents(tabId)?.setAudioMuted(runtime.muted)
    this.store.commit(false)
  }

  zoom(step: -1 | 0 | 1): void {
    const tabId = this.activeTabId()
    const factor = tabId ? this.views.zoom(tabId, step) : null
    if (factor !== null) this.toast(`Zoom ${Math.round(factor * 100)}%`)
  }

  cycleTab(delta: 1 | -1): void {
    const order = this.order()
    if (order.length === 0) return
    const current = this.activeTabId()
    const index = current ? order.indexOf(current) : -1
    const next = index < 0 ? (delta > 0 ? 0 : order.length - 1) : (index + delta + order.length) % order.length
    this.activateTab(order[next])
  }

  /** ⌘1–⌘8 pick a tab by position; ⌘9 always picks the last one. */
  activateIndex(position: number): void {
    const order = this.order()
    const tabId = position === 9 ? order[order.length - 1] : order[position - 1]
    if (tabId) this.activateTab(tabId)
  }

  reopenClosed(): void {
    const closed = this.closed.pop()
    if (!closed) return
    const space = this.spaceById(closed.spaceId) ?? this.activeSpace()
    const tab: TabRecord = { ...closed.record, lastActiveAt: Date.now() }
    this.state.tabs[tab.id] = tab
    space.today.splice(Math.min(closed.index, space.today.length), 0, tab.id)
    if (closed.archivedId) this.state.archive = this.state.archive.filter((entry) => entry.id !== closed.archivedId)
    if (closed.navigation) this.views.ensure(tab.id, closed.navigation)
    this.activateTab(tab.id)
  }

  /** Removes a tab entirely, without archiving it or picking a new active tab. */
  private discard(tabId: TabId): void {
    const location = this.locate(tabId)
    this.leaveSplit(tabId)
    if (location) location.list.splice(location.list.indexOf(tabId), 1)
    this.unloadView(tabId)
    delete this.state.tabs[tabId]
    this.store.dropRuntime(tabId)
    if (this.store.fullscreenTabId === tabId) this.store.fullscreenTabId = null
  }

  private unloadView(tabId: TabId): void {
    this.window?.detach(tabId)
    this.views.destroy(tabId)
    if (this.store.find?.tabId === tabId) this.store.find = null
  }

  /** The most recently used loaded tab still in the space, if any. */
  private fallbackTab(space: Space, exclude: TabId[]): TabId | null {
    const candidates = this.order(space).filter((id) => !exclude.includes(id) && this.store.runtimeOf(id).loaded)
    candidates.sort((a, b) => this.state.tabs[b].lastActiveAt - this.state.tabs[a].lastActiveAt)
    return candidates[0] ?? null
  }

  /** Fixes up active tabs after tabs moved or closed, then redraws and saves. */
  private settle(previousActive: TabId | null): void {
    for (const space of this.state.spaces) {
      const id = space.activeTabId
      if (id && !this.order(space).includes(id)) space.activeTabId = this.fallbackTab(space, [id])
    }
    const active = this.activeTabId()
    if (active && active !== previousActive) this.window?.focusTab(active)
    else this.window?.layout()
    this.store.commit()
  }

  // ---------------------------------------------------------------------------------------------
  // Split view

  private groupFor(tabId: TabId): SplitGroup {
    const tab = this.state.tabs[tabId]
    const existing = tab.splitId ? this.state.splits[tab.splitId] : undefined
    if (existing) return existing
    const group: SplitGroup = { id: newId(), tabIds: [tabId], sizes: [1] }
    this.state.splits[group.id] = group
    tab.splitId = group.id
    return group
  }

  private joinGroup(group: SplitGroup, tabId: TabId): void {
    group.tabIds.push(tabId)
    group.sizes = equalSizes(group.tabIds.length)
    this.state.tabs[tabId].splitId = group.id
  }

  /** Opens `url` in a new pane next to the active tab. Returns null when that isn't possible. */
  private openInSplit(url: string): TabId | null {
    const anchorId = this.activeTabId()
    const anchor = anchorId ? this.locate(anchorId) : null
    if (!anchorId || !anchor) return null
    if (!anchor.space) {
      this.toast('Favorites can’t be shown in Split View')
      return null
    }
    const existing = this.state.tabs[anchorId].splitId
    if (existing && (this.state.splits[existing]?.tabIds.length ?? 0) >= MAX_SPLIT_PANES) {
      this.toast(`Split View holds up to ${MAX_SPLIT_PANES} tabs`)
      return null
    }
    const group = this.groupFor(anchorId)
    const tab = makeTab(url)
    if (anchor.section === 'pinned') tab.pinnedUrl = url
    this.state.tabs[tab.id] = tab
    anchor.list.splice(anchor.list.indexOf(group.tabIds[group.tabIds.length - 1]) + 1, 0, tab.id)
    this.joinGroup(group, tab.id)
    this.activateTab(tab.id)
    return tab.id
  }

  /** Puts a tab beside the active tab in Split View. */
  splitWithActive(tabId: TabId): void {
    const anchorId = this.activeTabId()
    if (!anchorId || anchorId === tabId) return
    const anchor = this.locate(anchorId)
    const from = this.locate(tabId)
    if (!anchor || !from) return
    if (!anchor.space || !from.space) {
      this.toast('Favorites can’t be shown in Split View')
      return
    }
    const anchorSplit = this.state.tabs[anchorId].splitId
    if (anchorSplit && anchorSplit === this.state.tabs[tabId].splitId) return
    if (anchorSplit && (this.state.splits[anchorSplit]?.tabIds.length ?? 0) >= MAX_SPLIT_PANES) {
      this.toast(`Split View holds up to ${MAX_SPLIT_PANES} tabs`)
      return
    }

    const previousActive = anchorId
    this.leaveSplit(tabId)
    const group = this.groupFor(anchorId)
    from.list.splice(from.list.indexOf(tabId), 1)
    anchor.list.splice(anchor.list.indexOf(group.tabIds[group.tabIds.length - 1]) + 1, 0, tabId)
    const tab = this.state.tabs[tabId]
    tab.pinnedUrl = anchor.section === 'pinned' ? (tab.pinnedUrl ?? this.currentUrl(tabId)) : null
    if (from.space.profile !== anchor.space.profile) this.unloadView(tabId)
    this.joinGroup(group, tabId)
    this.activeSpace().activeTabId = tabId
    this.settle(previousActive)
  }

  private leaveSplit(tabId: TabId): void {
    const tab = this.state.tabs[tabId]
    if (!tab?.splitId) return
    const group = this.state.splits[tab.splitId]
    tab.splitId = null
    if (!group) return
    const index = group.tabIds.indexOf(tabId)
    if (index >= 0) {
      group.tabIds.splice(index, 1)
      group.sizes.splice(index, 1)
    }
    if (group.tabIds.length < 2) this.dissolve(group)
    else group.sizes = normalize(group.sizes)
  }

  private dissolve(group: SplitGroup): void {
    for (const id of group.tabIds) {
      const tab = this.state.tabs[id]
      if (tab) tab.splitId = null
    }
    delete this.state.splits[group.id]
  }

  separateSplit(splitId: string): void {
    const group = this.state.splits[splitId]
    if (!group) return
    this.dissolve(group)
    this.window?.layout()
    this.store.commit()
  }

  resizeSplit(splitId: string, sizes: number[]): void {
    const group = this.state.splits[splitId]
    if (!group || !Array.isArray(sizes) || sizes.length !== group.tabIds.length) return
    if (!sizes.every((size) => typeof size === 'number' && size > 0.05)) return
    group.sizes = normalize(sizes)
    this.window?.layout()
    this.store.commit()
  }

  // ---------------------------------------------------------------------------------------------
  // Spaces

  activateSpace(spaceId: SpaceId): void {
    const space = this.spaceById(spaceId)
    if (!space || space.id === this.state.activeSpaceId) return
    this.state.activeSpaceId = space.id
    if (this.store.find) this.stopFind(false)
    if (space.activeTabId) this.window?.focusTab(space.activeTabId)
    else this.window?.layout()
    this.store.commit()
  }

  cycleSpace(delta: 1 | -1): void {
    const { spaces } = this.state
    const index = spaces.indexOf(this.activeSpace())
    this.activateSpace(spaces[(index + delta + spaces.length) % spaces.length].id)
  }

  activateSpaceIndex(position: number): void {
    const space = this.state.spaces[position - 1]
    if (space) this.activateSpace(space.id)
  }

  private createSpace(name: string, icon: string, color: SpaceColor, isolated: boolean): void {
    const profile = isolated ? `profile-${newId()}` : 'default'
    const space = makeSpace(name.trim() || 'Untitled', icon || '✦', SPACE_COLORS.includes(color) ? color : 'blue', profile)
    this.state.spaces.push(space)
    this.activateSpace(space.id)
  }

  private updateSpace(spaceId: SpaceId, patch: { name?: string; icon?: string; color?: SpaceColor }): void {
    const space = this.spaceById(spaceId)
    if (!space) return
    if (patch.name?.trim()) space.name = patch.name.trim()
    if (patch.icon) space.icon = patch.icon
    if (patch.color && SPACE_COLORS.includes(patch.color)) space.color = patch.color
    this.store.commit()
  }

  private deleteSpace(spaceId: SpaceId): void {
    const space = this.spaceById(spaceId)
    if (!space || this.state.spaces.length <= 1) return
    const previousActive = this.activeTabId()
    for (const id of [...space.pinned, ...space.today]) this.discard(id)
    const index = this.state.spaces.indexOf(space)
    this.state.spaces.splice(index, 1)
    if (this.state.activeSpaceId === spaceId) this.state.activeSpaceId = this.state.spaces[Math.max(0, index - 1)].id
    // A deleted space's private profile (cookies, storage) goes with it.
    if (space.profile !== 'default' && !this.state.spaces.some((other) => other.profile === space.profile)) {
      session.fromPartition(`persist:${space.profile}`).clearStorageData().catch(() => undefined)
    }
    this.settle(previousActive)
  }

  /** Archives every Today tab in the space, like Arc's "Clear" button. */
  private clearToday(spaceId: SpaceId): void {
    const space = this.spaceById(spaceId)
    if (!space) return
    const previousActive = this.activeTabId()
    for (const id of [...space.today]) {
      const tab = this.state.tabs[id]
      if (tab) this.archive(tab, space.id)
      this.discard(id)
    }
    this.settle(previousActive)
  }

  // ---------------------------------------------------------------------------------------------
  // Archive

  private archive(tab: TabRecord, spaceId: SpaceId): string | null {
    const url = this.currentUrl(tab.id) || tab.url
    if (!url || url === 'about:blank') return null
    const id = newId()
    this.store.addArchived({ id, url, title: tab.customTitle || tab.title, favicon: tab.favicon, spaceId, archivedAt: Date.now() })
    return id
  }

  private archiveStaleTabs(): void {
    const hours = this.state.settings.archiveAfterHours
    if (!(hours > 0)) return
    const cutoff = Date.now() - hours * 3_600_000
    const onScreen = new Set(this.visiblePanes().tabIds)
    let archived = false
    for (const space of this.state.spaces) {
      for (const id of [...space.today]) {
        const tab = this.state.tabs[id]
        if (!tab || tab.lastActiveAt > cutoff || onScreen.has(id) || space.activeTabId === id) continue
        if (this.store.runtimeOf(id).audible) continue
        this.archive(tab, space.id)
        this.discard(id)
        archived = true
      }
    }
    if (archived) this.settle(this.activeTabId())
  }

  private restoreArchived(id: string): void {
    const index = this.state.archive.findIndex((entry) => entry.id === id)
    if (index < 0) return
    const [entry] = this.state.archive.splice(index, 1)
    this.newTab(entry.url, { spaceId: this.spaceById(entry.spaceId)?.id, title: entry.title, favicon: entry.favicon })
  }

  // ---------------------------------------------------------------------------------------------
  // Settings and layout

  private updateSettings(patch: Partial<Settings>): void {
    const settings = this.state.settings
    if (patch.searchEngine && patch.searchEngine in SEARCH_ENGINES) settings.searchEngine = patch.searchEngine
    if (typeof patch.searchSuggestions === 'boolean') settings.searchSuggestions = patch.searchSuggestions
    if (typeof patch.archiveAfterHours === 'number' && patch.archiveAfterHours >= 0) settings.archiveAfterHours = patch.archiveAfterHours
    if (patch.theme === 'system' || patch.theme === 'light' || patch.theme === 'dark') {
      settings.theme = patch.theme
      nativeTheme.themeSource = patch.theme
    }
    this.store.commit()
  }

  private updateUI(patch: Partial<UIState>): void {
    const { ui } = this.state
    if (typeof patch.sidebarWidth === 'number') {
      ui.sidebarWidth = Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, Math.round(patch.sidebarWidth)))
    }
    if (typeof patch.sidebarCollapsed === 'boolean') ui.sidebarCollapsed = patch.sidebarCollapsed
    this.store.commit()
  }

  toggleSidebar(): void {
    this.updateUI({ sidebarCollapsed: !this.state.ui.sidebarCollapsed })
  }

  // ---------------------------------------------------------------------------------------------
  // Find in page

  find(text: string, options: { forward: boolean; newSearch: boolean }): void {
    const tabId = this.activeTabId()
    const webContents = tabId ? this.views.webContents(tabId) : undefined
    if (!tabId || !webContents) return
    if (this.store.find?.tabId !== tabId || !text) this.store.find = { tabId, matches: 0, activeMatch: 0 }
    // Electron's `findNext` means "begin a new find session".
    if (text) webContents.findInPage(text, { forward: options.forward, findNext: options.newSearch })
    else webContents.stopFindInPage('clearSelection')
    this.store.commit(false)
  }

  stopFind(focusPage = true): void {
    const { find } = this.store
    if (find) this.views.webContents(find.tabId)?.stopFindInPage('clearSelection')
    this.store.find = null
    this.store.commit(false)
    const active = this.activeTabId()
    if (focusPage && active) this.window?.focusTab(active)
  }

  // ---------------------------------------------------------------------------------------------
  // TabHost: events from tab contents

  partitionFor(tabId: TabId): string | undefined {
    const profile = this.locate(tabId)?.space?.profile ?? 'default'
    if (profile === 'default') return undefined
    const partition = `persist:${profile}`
    this.configureSession(session.fromPartition(partition))
    return partition
  }

  searchUrl(query: string): string {
    return searchUrl(this.state.settings.searchEngine, query)
  }

  onNavigate(tabId: TabId, url: string, inPage: boolean): void {
    // A full navigation's title arrives later through onTitle.
    this.history.add(url, inPage ? (this.state.tabs[tabId]?.title ?? '') : '')
  }

  onTitle(_tabId: TabId, url: string, title: string): void {
    this.history.setTitle(url, title)
  }

  /** Clicking into one pane of a split view makes it the active tab. */
  onFocus(tabId: TabId): void {
    const space = this.activeSpace()
    if (space.activeTabId === tabId || !this.visiblePanes().tabIds.includes(tabId)) return
    this.state.tabs[tabId].lastActiveAt = Date.now()
    space.activeTabId = tabId
    if (this.store.find) this.stopFind(false)
    this.store.commit()
  }

  onContextMenu(tabId: TabId, params: ContextMenuParams): void {
    const webContents = this.views.webContents(tabId)
    if (webContents) showPageMenu(this, tabId, webContents, params)
  }

  onWindowOpen(openerId: TabId, details: HandlerDetails): WindowOpenHandlerResponse {
    const { url, disposition, features } = details
    if (/^javascript:/i.test(url)) return { action: 'deny' }

    // Sized popups (OAuth, payment flows) get a real window so `window.opener` keeps working.
    if (disposition === 'new-window' && /\b(width|height|popup)\b/i.test(features)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          autoHideMenuBar: true,
          backgroundColor: '#ffffff',
          webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
        }
      }
    }

    const background = disposition === 'background-tab'
    return {
      action: 'allow',
      outlivesOpener: true,
      createWindow: (options) => {
        const guest = (options as { webContents?: WebContents }).webContents
        if (guest) {
          this.adoptTab(guest, openerId, url, background)
          return guest
        }
        const tabId = this.newTab(url, { background, spaceId: this.locate(openerId)?.space?.id })
        return this.views.ensure(tabId)!.webContents
      }
    }
  }

  private adoptTab(webContents: WebContents, openerId: TabId, url: string, background: boolean): void {
    const space = this.locate(openerId)?.space ?? this.activeSpace()
    const tab = makeTab(url)
    this.state.tabs[tab.id] = tab
    space.today.unshift(tab.id)
    this.views.adopt(tab.id, webContents)
    if (background) this.store.commit()
    else this.activateTab(tab.id)
  }

  onPopup(window: BrowserWindow): void {
    // Links a popup opens in new windows land in the main window as tabs.
    window.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:/i.test(url)) this.newTab(url)
      return { action: 'deny' }
    })
  }

  onFound(tabId: TabId, result: Result): void {
    if (this.store.find?.tabId !== tabId) return
    this.store.find = { tabId, matches: result.matches, activeMatch: result.activeMatchOrdinal }
    this.store.commit(false)
  }

  onFullscreen(tabId: TabId, active: boolean): void {
    this.store.fullscreenTabId = active ? tabId : null
    this.window?.layout()
    this.store.commit(false)
  }

  onCrashed(tabId: TabId): void {
    if (this.visiblePanes().tabIds.includes(tabId)) this.toast('This tab crashed. Reload to try again.')
  }

  private configureSession(target: Session): void {
    if (this.configured.has(target)) return
    this.configured.add(target)
    installPermissions(target, {
      window: () => this.window?.win ?? null,
      decisions: () => this.state.permissions,
      save: () => this.store.save()
    })
    installDownloads(target, this.store, (message) => this.toast(message))
  }
}
