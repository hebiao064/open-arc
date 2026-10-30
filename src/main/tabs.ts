import {
  WebContentsView,
  type BrowserWindow,
  type ContextMenuParams,
  type HandlerDetails,
  type NavigationEntry,
  type Result,
  type WebContents,
  type WebPreferences,
  type WindowOpenHandlerResponse
} from 'electron'
import { PANE_RADIUS } from '../shared/layout'
import type { TabId } from '../shared/types'
import { displayHost, samePage } from '../shared/url'
import { errorPageUrl, parseErrorPage } from './error-page'
import type { Store } from './store'

const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5]
const ERR_ABORTED = -3
const ERR_NAME_NOT_RESOLVED = -105

const TAB_PREFERENCES: WebPreferences = {
  sandbox: true,
  contextIsolation: true,
  nodeIntegration: false,
  webviewTag: false,
  spellcheck: true,
  scrollBounce: true
}

/** What the tab views need from the browser. */
export interface TabHost {
  partitionFor(tabId: TabId): string | undefined
  searchUrl(query: string): string
  onNavigate(tabId: TabId, url: string, inPage: boolean): void
  onTitle(tabId: TabId, url: string, title: string): void
  onFocus(tabId: TabId): void
  onContextMenu(tabId: TabId, params: ContextMenuParams): void
  onWindowOpen(tabId: TabId, details: HandlerDetails): WindowOpenHandlerResponse
  onPopup(window: BrowserWindow): void
  onFound(tabId: TabId, result: Result): void
  onFullscreen(tabId: TabId, active: boolean): void
  onCrashed(tabId: TabId): void
}

export interface SavedNavigation {
  entries: NavigationEntry[]
  index: number
}

/** Owns the WebContentsView of every loaded tab. Unloaded tabs have no view. */
export class TabViews {
  private readonly views = new Map<TabId, WebContentsView>()

  constructor(
    private readonly store: Store,
    private readonly host: TabHost
  ) {}

  get(tabId: TabId): WebContentsView | undefined {
    return this.views.get(tabId)
  }

  webContents(tabId: TabId): WebContents | undefined {
    const webContents = this.views.get(tabId)?.webContents
    return webContents && !webContents.isDestroyed() ? webContents : undefined
  }

  /** Returns the tab's view, creating it and loading the tab when it isn't loaded yet. */
  ensure(tabId: TabId, restore?: SavedNavigation): WebContentsView | undefined {
    const existing = this.views.get(tabId)
    if (existing) return existing
    const tab = this.store.state.tabs[tabId]
    if (!tab) return undefined

    const partition = this.host.partitionFor(tabId)
    const view = new WebContentsView({ webPreferences: partition ? { ...TAB_PREFERENCES, partition } : TAB_PREFERENCES })
    this.register(tabId, view)
    const { navigationHistory } = view.webContents
    const load = restore?.entries.length
      ? navigationHistory.restore({ entries: restore.entries, index: restore.index })
      : view.webContents.loadURL(tab.url || 'about:blank')
    // Failures show up through did-fail-load.
    load.catch(() => undefined)
    return view
  }

  /** Wraps contents Chromium created for window.open, so the opener relationship survives. */
  adopt(tabId: TabId, webContents: WebContents): WebContentsView {
    const view = new WebContentsView({ webContents })
    this.register(tabId, view)
    return view
  }

  savedNavigation(tabId: TabId): SavedNavigation | undefined {
    const webContents = this.webContents(tabId)
    if (!webContents) return undefined
    const { navigationHistory } = webContents
    return { entries: navigationHistory.getAllEntries(), index: navigationHistory.getActiveIndex() }
  }

  destroy(tabId: TabId): void {
    const view = this.views.get(tabId)
    if (!view) return
    this.views.delete(tabId)
    if (!view.webContents.isDestroyed()) view.webContents.close()
    this.store.resetRuntime(tabId)
  }

  destroyAll(): void {
    for (const tabId of [...this.views.keys()]) this.destroy(tabId)
  }

  /** Steps the zoom level in or out, or resets it with 0. Returns the new factor. */
  zoom(tabId: TabId, step: -1 | 0 | 1): number | null {
    const webContents = this.webContents(tabId)
    if (!webContents) return null
    const current = webContents.getZoomFactor()
    let next = 1
    if (step > 0) next = ZOOM_STEPS.find((z) => z > current + 0.01) ?? ZOOM_STEPS[ZOOM_STEPS.length - 1]
    if (step < 0) next = [...ZOOM_STEPS].reverse().find((z) => z < current - 0.01) ?? ZOOM_STEPS[0]
    webContents.setZoomFactor(next)
    return next
  }

  private register(tabId: TabId, view: WebContentsView): void {
    view.setBackgroundColor('#ffffff')
    view.setBorderRadius(PANE_RADIUS)
    this.views.set(tabId, view)
    const runtime = this.store.runtimeOf(tabId)
    runtime.loaded = true
    runtime.crashed = false
    if (runtime.muted) view.webContents.setAudioMuted(true)
    this.wire(tabId, view.webContents)
    this.store.commit(false)
  }

  private wire(tabId: TabId, webContents: WebContents): void {
    const { store, host } = this
    // Events can still arrive from contents that were replaced or closed.
    const current = () => this.views.get(tabId)?.webContents === webContents
    const runtime = () => store.runtimeOf(tabId)
    const syncHistory = () => {
      const state = runtime()
      state.canGoBack = webContents.navigationHistory.canGoBack()
      state.canGoForward = webContents.navigationHistory.canGoForward()
    }

    const committed = (url: string, inPage: boolean) => {
      const tab = store.state.tabs[tabId]
      if (!current() || !tab) return
      syncHistory()
      if (url.startsWith('chrome-error:')) return
      const error = parseErrorPage(url)
      if (error) {
        // Chromium keeps a blank entry for the failed load; drop it so Back skips over it.
        const history = webContents.navigationHistory
        const previous = history.getActiveIndex() - 1
        if (previous >= 0 && samePage(history.getEntryAtIndex(previous).url, error.url)) {
          history.removeEntryAtIndex(previous)
          syncHistory()
        }
        // Keep showing the address that failed rather than the error page's data: URL.
        runtime().error = error
        tab.url = error.url
        store.commit()
        return
      }
      runtime().error = null
      tab.url = url
      host.onNavigate(tabId, url, inPage)
      store.commit()
    }

    webContents.setWindowOpenHandler((details) => host.onWindowOpen(tabId, details))
    webContents.on('did-create-window', (window) => host.onPopup(window))

    webContents.on('did-start-loading', () => {
      if (!current()) return
      const state = runtime()
      state.loading = true
      state.crashed = false
      store.commit(false)
    })
    webContents.on('did-stop-loading', () => {
      if (!current()) return
      runtime().loading = false
      syncHistory()
      store.commit(false)
    })
    webContents.on('did-navigate', (_event, url) => committed(url, false))
    webContents.on('did-navigate-in-page', (_event, url, isMainFrame) => {
      if (isMainFrame) committed(url, true)
    })
    webContents.on('page-title-updated', (_event, title) => {
      const tab = store.state.tabs[tabId]
      if (!current() || !tab || runtime().error) return
      tab.title = title
      host.onTitle(tabId, webContents.getURL(), title)
      store.commit()
    })
    webContents.on('page-favicon-updated', (_event, favicons) => {
      const tab = store.state.tabs[tabId]
      const icon = favicons.find((url) => /^(https?:|data:image\/)/i.test(url))
      if (!current() || !tab || !icon || tab.favicon === icon) return
      tab.favicon = icon
      store.commit()
    })
    webContents.on('did-fail-load', (_event, code, description, url, isMainFrame) => {
      if (!current() || !isMainFrame || code === ERR_ABORTED || url.startsWith('data:')) return
      const tab = store.state.tabs[tabId]
      if (tab) {
        tab.url = url
        tab.title = displayHost(url)
      }
      const error = { url, code, description }
      runtime().error = error
      store.commit()
      const search = code === ERR_NAME_NOT_RESOLVED ? host.searchUrl(displayHost(url)) : null
      webContents.loadURL(errorPageUrl(error, search)).catch(() => undefined)
    })
    webContents.on('audio-state-changed', (event) => {
      if (!current()) return
      runtime().audible = event.audible
      store.commit(false)
    })
    webContents.on('render-process-gone', (_event, details) => {
      if (!current() || details.reason === 'clean-exit') return
      const state = runtime()
      state.crashed = true
      state.loading = false
      store.commit(false)
      host.onCrashed(tabId)
    })
    webContents.on('focus', () => {
      if (current()) host.onFocus(tabId)
    })
    webContents.on('context-menu', (_event, params) => host.onContextMenu(tabId, params))
    webContents.on('found-in-page', (_event, result) => host.onFound(tabId, result))
    webContents.on('enter-html-full-screen', () => host.onFullscreen(tabId, true))
    webContents.on('leave-html-full-screen', () => host.onFullscreen(tabId, false))
    webContents.on('zoom-changed', (_event, direction) => this.zoom(tabId, direction === 'in' ? 1 : -1))
    webContents.on('dom-ready', () => {
      // Allow trackpad pinch-to-zoom.
      webContents.setVisualZoomLevelLimits(1, 3).catch(() => undefined)
    })
  }
}
