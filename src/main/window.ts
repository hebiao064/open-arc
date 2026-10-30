import path from 'node:path'
import { BrowserWindow, nativeTheme, screen, type WebContentsView } from 'electron'
import { IPC } from '../shared/api'
import { PANE_RADIUS, paneRects } from '../shared/layout'
import type { AppState, PaneCapture, Rect, TabId, UICommand, Viewport } from '../shared/types'
import type { Browser } from './browser'
import type { WindowBounds } from './store'

const isMac = process.platform === 'darwin'

function restoreBounds(saved: WindowBounds | null): Partial<Rect> {
  if (!saved) return { width: 1280, height: 820 }
  const { x, y, width, height } = saved
  if (x === undefined || y === undefined) return { width, height }
  const onScreen = screen.getAllDisplays().some(({ workArea: area }) => {
    return x < area.x + area.width - 100 && x + width > area.x + 100 && y >= area.y - 20 && y < area.y + area.height - 100
  })
  return onScreen ? { x, y, width, height } : { width, height }
}

const finite = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0)

/**
 * The browser window. The UI renderer fills the whole window; tab views are native views placed
 * on top of it, in the content area the renderer reports through `setViewport`.
 */
export class AppWindow {
  readonly win: BrowserWindow
  private viewport: Viewport = { insets: { top: 0, right: 0, bottom: 0, left: 0 }, hidden: true, trafficLights: true }
  private readonly attached = new Map<TabId, WebContentsView>()
  private pendingFocus: TabId | null = null
  private boundsTimer: ReturnType<typeof setTimeout> | null = null

  constructor(private readonly browser: Browser) {
    const saved = browser.store.state.window
    this.win = new BrowserWindow({
      ...restoreBounds(saved),
      minWidth: 640,
      minHeight: 420,
      show: false,
      title: 'Open Arc',
      backgroundColor: nativeTheme.shouldUseDarkColors ? '#1e1f26' : '#dde6f6',
      ...(isMac ? { titleBarStyle: 'hidden' as const, trafficLightPosition: { x: 16, y: 16 } } : { autoHideMenuBar: true }),
      webPreferences: {
        preload: path.join(__dirname, '../preload/index.js'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        spellcheck: false
      }
    })
    if (saved?.maximized) this.win.maximize()

    const ui = this.win.webContents
    // The UI must never navigate away, e.g. when a link is dropped on it.
    ui.on('will-navigate', (event) => event.preventDefault())
    ui.setWindowOpenHandler(() => ({ action: 'deny' }))

    this.win.once('ready-to-show', () => this.win.show())
    this.win.on('resize', () => {
      this.layout()
      this.saveBoundsSoon()
    })
    this.win.on('move', () => this.saveBoundsSoon())
    this.win.on('close', () => this.saveBounds())

    const devServer = process.env.ELECTRON_RENDERER_URL
    if (devServer) void this.win.loadURL(devServer)
    else void this.win.loadFile(path.join(__dirname, '../renderer/index.html'))
  }

  setViewport(viewport: Viewport): void {
    const reappeared = this.viewport.hidden && !viewport.hidden
    this.viewport = {
      insets: {
        top: finite(viewport.insets?.top),
        right: finite(viewport.insets?.right),
        bottom: finite(viewport.insets?.bottom),
        left: finite(viewport.insets?.left)
      },
      hidden: !!viewport.hidden,
      trafficLights: viewport.trafficLights !== false
    }
    if (isMac) this.win.setWindowButtonVisibility(this.viewport.trafficLights)
    // Overlays take keyboard focus; hand it back to the page when they close.
    if (reappeared) this.pendingFocus ??= this.browser.activeTabId()
    this.layout()
  }

  /** Attaches the visible tabs' views at their positions and detaches the rest. */
  layout(): void {
    if (this.win.isDestroyed()) return
    const [width, height] = this.win.getContentSize()
    const { store } = this.browser
    const fullscreen = store.fullscreenTabId && store.state.tabs[store.fullscreenTabId] ? store.fullscreenTabId : null

    let placements: Array<[TabId, Rect]> = []
    if (fullscreen) {
      placements = [[fullscreen, { x: 0, y: 0, width, height }]]
    } else if (!this.viewport.hidden) {
      const { insets } = this.viewport
      const area = {
        x: insets.left,
        y: insets.top,
        width: Math.max(0, width - insets.left - insets.right),
        height: Math.max(0, height - insets.top - insets.bottom)
      }
      const panes = this.browser.visiblePanes()
      placements = paneRects(area, panes.sizes).map((rect, i): [TabId, Rect] => [panes.tabIds[i], rect])
    }

    const wanted = new Set(placements.map(([tabId]) => tabId))
    for (const [tabId, view] of this.attached) {
      if (wanted.has(tabId) && this.browser.views.get(tabId) === view) continue
      this.win.contentView.removeChildView(view)
      this.attached.delete(tabId)
    }
    for (const [tabId, rect] of placements) {
      const view = this.browser.views.ensure(tabId)
      if (!view) continue
      if (!this.attached.has(tabId)) {
        this.win.contentView.addChildView(view)
        this.attached.set(tabId, view)
      }
      view.setBounds(rect)
      view.setBorderRadius(fullscreen ? 0 : PANE_RADIUS)
    }

    const focus = this.pendingFocus ? this.attached.get(this.pendingFocus) : undefined
    if (focus) {
      this.pendingFocus = null
      focus.webContents.focus()
    }
  }

  /** Focuses the tab's page as soon as it is on screen. */
  focusTab(tabId: TabId): void {
    this.pendingFocus = tabId
    this.layout()
  }

  focusUI(): void {
    this.pendingFocus = null
    this.win.webContents.focus()
  }

  detach(tabId: TabId): void {
    const view = this.attached.get(tabId)
    if (!view) return
    this.win.contentView.removeChildView(view)
    this.attached.delete(tabId)
  }

  /** Screenshots of the visible tabs, so the UI can show them while the real views are hidden. */
  async capture(): Promise<PaneCapture[]> {
    const shots: PaneCapture[] = []
    for (const [tabId, view] of this.attached) {
      const { webContents } = view
      if (webContents.isDestroyed()) continue
      try {
        const image = await webContents.capturePage()
        if (image.isEmpty()) continue
        const scaled = image.resize({ width: Math.max(1, view.getBounds().width), quality: 'good' })
        shots.push({ tabId, dataUrl: `data:image/jpeg;base64,${scaled.toJPEG(85).toString('base64')}` })
      } catch {
        // The page may be mid-navigation; the UI falls back to a blank frame.
      }
    }
    return shots
  }

  send(command: UICommand): void {
    if (!this.win.isDestroyed()) this.win.webContents.send(IPC.command, command)
  }

  sendState(state: AppState): void {
    if (!this.win.isDestroyed()) this.win.webContents.send(IPC.state, state)
  }

  private saveBoundsSoon(): void {
    if (this.boundsTimer) clearTimeout(this.boundsTimer)
    this.boundsTimer = setTimeout(() => this.saveBounds(), 500)
  }

  private saveBounds(): void {
    if (this.boundsTimer) clearTimeout(this.boundsTimer)
    this.boundsTimer = null
    if (this.win.isDestroyed() || this.win.isFullScreen()) return
    const { x, y, width, height } = this.win.getNormalBounds()
    this.browser.store.state.window = { x, y, width, height, maximized: this.win.isMaximized() }
    this.browser.store.save()
  }
}
