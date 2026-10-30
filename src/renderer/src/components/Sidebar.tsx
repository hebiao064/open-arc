import { useEffect, useRef, type PointerEvent as ReactPointerEvent, type WheelEvent } from 'react'
import {
  Archive,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  CircleAlert,
  Download,
  Ellipsis,
  FolderOpen,
  Link,
  Lock,
  PanelLeft,
  Plus,
  RotateCw,
  Shield,
  TriangleAlert,
  Volume2,
  X
} from 'lucide-react'
import type { AppState, DownloadState, Space, TabState } from '../../../shared/types'
import { displayHost, isWebUrl } from '../../../shared/url'
import { dragSource, dropZone, useDragged, useDropTarget } from '../lib/dnd'
import { showSpaceMenu, showTabMenu } from '../lib/menus'
import { dispatch, useAppState } from '../lib/state'
import { openCommandBar, openDialog, ui, useUI } from '../lib/ui'
import { activeSpace, cls, formatBytes, isMac, locateTab, rowsFor, shortcut, stop, tabTitle, tabUrl } from '../lib/util'
import { Favicon, IconButton } from './common'
import { SplitRow, TabRow, activate } from './TabRows'

const MIN_WIDTH = 180
const MAX_WIDTH = 420

export function Sidebar({ floating = false }: { floating?: boolean }) {
  const state = useAppState()
  const space = activeSpace(state)
  const activeId = space.activeTabId
  const active = activeId ? state.tabs[activeId] : undefined
  const leaveTimer = useRef<number | undefined>(undefined)

  return (
    <aside
      className={cls('sidebar', floating && 'floating')}
      onMouseEnter={() => window.clearTimeout(leaveTimer.current)}
      onMouseLeave={() => {
        if (floating) leaveTimer.current = window.setTimeout(() => ui.set({ peek: false }), 350)
      }}
    >
      <Toolbar tab={active} collapsed={state.ui.sidebarCollapsed} />
      <AddressBar tab={active} />
      <Favorites state={state} activeId={activeId} />
      <SpacePage state={state} space={space} activeId={activeId} />
      <Toasts />
      <BottomBar state={state} />
      {!floating && <ResizeHandle width={state.ui.sidebarWidth} />}
    </aside>
  )
}

function Toolbar({ tab, collapsed }: { tab?: TabState; collapsed: boolean }) {
  const run = (type: 'tab/back' | 'tab/forward' | 'tab/reload' | 'tab/stop') => () => {
    if (tab) void dispatch({ type, tabId: tab.id })
  }
  return (
    <div className="toolbar drag">
      <div className="toolbar-spacer" />
      <IconButton
        label={`Toggle Sidebar (${shortcut('Mod+S')})`}
        onClick={() => {
          ui.set({ peek: false })
          void dispatch({ type: 'ui/update', patch: { sidebarCollapsed: !collapsed } })
        }}
      >
        <PanelLeft size={16} />
      </IconButton>
      <IconButton label="Back" disabled={!tab?.canGoBack} onClick={run('tab/back')}>
        <ArrowLeft size={16} />
      </IconButton>
      <IconButton label="Forward" disabled={!tab?.canGoForward} onClick={run('tab/forward')}>
        <ArrowRight size={16} />
      </IconButton>
      {tab?.loading ? (
        <IconButton label="Stop" onClick={run('tab/stop')}>
          <X size={16} />
        </IconButton>
      ) : (
        <IconButton label={`Reload (${shortcut('Mod+R')})`} disabled={!tab} onClick={run('tab/reload')}>
          <RotateCw size={15} />
        </IconButton>
      )}
    </div>
  )
}

function SiteStatus({ tab, url }: { tab: TabState; url: string }) {
  if (tab.error) return <CircleAlert size={12} className="address-icon insecure" />
  if (url.startsWith('https:')) return <Lock size={12} className="address-icon" />
  return <TriangleAlert size={12} className="address-icon insecure" />
}

function AddressBar({ tab }: { tab?: TabState }) {
  const url = tab ? tabUrl(tab) : ''
  return (
    <div
      className={cls('address', tab?.loading && 'loading')}
      title={url}
      onClick={() => openCommandBar(tab ? 'current' : 'new')}
    >
      {tab && isWebUrl(url) && <SiteStatus tab={tab} url={url} />}
      <span className="address-text">{tab ? displayHost(url) : 'Search or enter address'}</span>
      {tab && (
        <IconButton
          label={`Copy URL (${shortcut('Mod+Shift+C')})`}
          className="address-copy"
          onClick={stop(() => void dispatch({ type: 'tab/copyUrl', tabId: tab.id }))}
        >
          <Link size={13} />
        </IconButton>
      )}
    </div>
  )
}

function Favorites({ state, activeId }: { state: AppState; activeId: string | null }) {
  const dragged = useDragged()
  const over = useDropTarget('favorites')
  const zone = dropZone(
    'favorites',
    'grid',
    (beforeId, { tabId, url }) => {
      const target = { section: 'favorites' as const, beforeId }
      if (tabId) void dispatch({ type: 'tab/move', tabId, target })
      else if (url) void dispatch({ type: 'tab/new', url, background: true, target })
    },
    (tab) => !tab?.group
  )
  const ids = state.favorites
  if (ids.length === 0 && !dragged) return null
  return (
    <div className={cls('favorites', ids.length === 0 && 'empty')} {...zone}>
      {ids.map((id) => {
        const tab = state.tabs[id]
        if (!tab) return null
        return (
          <div
            key={id}
            className={cls('favorite', id === activeId && 'active', over?.beforeId === id && 'drop-before')}
            data-drop-id={id}
            title={tabTitle(tab)}
            {...dragSource(id, tabUrl(tab))}
            onClick={() => activate(id)}
            onMouseDown={(event) => event.button === 1 && event.preventDefault()}
            onAuxClick={(event) => event.button === 1 && void dispatch({ type: 'tab/unload', tabId: id })}
            onContextMenu={(event) => {
              event.preventDefault()
              void showTabMenu(tab, 'favorites')
            }}
          >
            <Favicon tab={tab} size={18} />
            {tab.audible && (
              <span className="favorite-badge">
                <Volume2 size={9} />
              </span>
            )}
          </div>
        )
      })}
      {ids.length === 0 ? (
        <div className={cls('list-hint', over && 'over')}>Drop here to add a favorite</div>
      ) : (
        over && over.beforeId === null && <div className="favorite ghost" />
      )}
    </div>
  )
}

/** Turns a horizontal two-finger swipe into a space switch, once per gesture. */
function useSwipe(onSwipe: (direction: 1 | -1) => void) {
  const total = useRef(0)
  const fired = useRef(false)
  const timer = useRef<number | undefined>(undefined)
  return (event: WheelEvent) => {
    if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return
    total.current += event.deltaX
    if (!fired.current && Math.abs(total.current) > 60) {
      fired.current = true
      onSwipe(total.current > 0 ? 1 : -1)
    }
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      total.current = 0
      fired.current = false
    }, 180)
  }
}

function SpacePage({ state, space, activeId }: { state: AppState; space: Space; activeId: string | null }) {
  const index = state.spaces.findIndex((s) => s.id === space.id)
  // Slide direction is fixed per space switch so re-renders don't restart the animation.
  const last = useRef({ id: space.id, index, direction: '' })
  if (last.current.id !== space.id) {
    last.current = { id: space.id, index, direction: index > last.current.index ? 'from-right' : 'from-left' }
  }
  const onWheel = useSwipe((direction) => {
    const next = state.spaces[index + direction]
    if (next) void dispatch({ type: 'space/activate', spaceId: next.id })
  })
  return (
    <div className="space-scroll" onWheel={onWheel}>
      <div key={space.id} className={cls('space-page', last.current.direction)}>
        <div
          className="space-header"
          onDoubleClick={() => openDialog({ type: 'edit-space', spaceId: space.id })}
          onContextMenu={(event) => {
            event.preventDefault()
            void showSpaceMenu(space)
          }}
        >
          <span className="space-header-icon">{space.icon}</span>
          <span className="space-header-name">{space.name}</span>
          {space.profile !== 'default' && (
            <span className="space-header-badge" title="Separate profile: this space has its own cookies and logins">
              <Shield size={11} />
            </span>
          )}
          <IconButton label="Space Options" className="space-header-more" onClick={() => void showSpaceMenu(space)}>
            <Ellipsis size={15} />
          </IconButton>
        </div>
        <TabList section="pinned" state={state} space={space} activeId={activeId} />
        <div className="today-divider">
          <span className="today-line" />
          {space.today.length > 0 && (
            <button
              type="button"
              className="today-clear"
              title="Archive all Today tabs"
              onClick={() => void dispatch({ type: 'space/clearToday', spaceId: space.id })}
            >
              <ArrowDown size={11} /> Clear
            </button>
          )}
        </div>
        <button type="button" className="new-tab" onClick={() => openCommandBar('new')}>
          <Plus size={15} />
          <span>New Tab</span>
        </button>
        <TabList section="today" state={state} space={space} activeId={activeId} />
      </div>
    </div>
  )
}

function TabList({
  section,
  state,
  space,
  activeId
}: {
  section: 'pinned' | 'today'
  state: AppState
  space: Space
  activeId: string | null
}) {
  const zoneId = `${section}:${space.id}`
  const dragged = useDragged()
  const over = useDropTarget(zoneId)
  const zone = dropZone(zoneId, 'list', (beforeId, { tabId, url }) => {
    const target = { section, spaceId: space.id, beforeId }
    if (tabId) void dispatch({ type: 'tab/move', tabId, target })
    else if (url) void dispatch({ type: 'tab/new', url, target })
  })
  const rows = rowsFor(section === 'pinned' ? space.pinned : space.today, state)
  return (
    <div className={cls('tab-list', section, dragged && 'dragging')} {...zone}>
      {rows.map((row) =>
        row.kind === 'split' ? (
          <SplitRow
            key={row.group.id}
            row={row}
            state={state}
            section={section}
            activeId={activeId}
            dropBefore={over?.beforeId === row.tabIds[0]}
          />
        ) : (
          <TabRow
            key={row.tabId}
            tab={state.tabs[row.tabId]}
            section={section}
            active={row.tabId === activeId}
            dropBefore={over?.beforeId === row.tabId}
          />
        )
      )}
      {rows.length === 0 && section === 'pinned' && dragged ? (
        // Stays up while hovered so the empty list doesn't collapse under the pointer.
        <div className={cls('list-hint', over && 'over')}>Drop here to pin</div>
      ) : (
        over && over.beforeId === null && <div className="drop-line" />
      )}
    </div>
  )
}

function Toasts() {
  const toasts = useUI((store) => store.toasts)
  // The downloads panel covers this spot and already shows what finished.
  const covered = useUI((store) => store.downloadsOpen)
  if (covered) return null
  return (
    <div className="toasts">
      {toasts.map((t) => (
        <div key={t.id} className="toast">
          {t.message}
        </div>
      ))}
    </div>
  )
}

function BottomBar({ state }: { state: AppState }) {
  const downloadsOpen = useUI((store) => store.downloadsOpen)
  const running = state.downloads.filter((d) => d.state === 'progressing')
  return (
    <div className="bottom-bar">
      <IconButton label={`Archived Tabs (${shortcut('Mod+Shift+A')})`} onClick={() => openDialog({ type: 'archive' })}>
        <Archive size={15} />
      </IconButton>
      <div className="downloads-anchor">
        <IconButton
          label="Downloads"
          className={cls(running.length > 0 && 'busy')}
          onClick={() => ui.set({ downloadsOpen: !downloadsOpen })}
        >
          <Download size={15} />
        </IconButton>
      </div>
      <div className="space-switcher">
        {state.spaces.map((space, index) => (
          <SpaceButton key={space.id} state={state} space={space} index={index} />
        ))}
      </div>
      <IconButton label={`New Space (${shortcut('Mod+Shift+N')})`} onClick={() => openDialog({ type: 'new-space' })}>
        <Plus size={16} />
      </IconButton>
      {downloadsOpen && <DownloadsPanel downloads={state.downloads} />}
    </div>
  )
}

function SpaceButton({ state, space, index }: { state: AppState; space: Space; index: number }) {
  const zoneId = `space:${space.id}`
  const over = useDropTarget(zoneId)
  const zone = dropZone(zoneId, 'list', (_beforeId, { tabId, url }) => {
    if (url) {
      void dispatch({ type: 'tab/new', url, target: { section: 'today', spaceId: space.id } })
      return
    }
    if (!tabId) return
    // Pinned tabs stay pinned when they move; everything else lands at the top of Today.
    const section = locateTab(state, tabId)?.section === 'pinned' ? 'pinned' : 'today'
    const beforeId = section === 'today' ? (space.today[0] ?? null) : null
    void dispatch({ type: 'tab/move', tabId, target: { section, spaceId: space.id, beforeId } })
  })
  const active = space.id === state.activeSpaceId
  return (
    <button
      type="button"
      className={cls('space-button', active && 'active', over && 'drop-target')}
      title={`${space.name} (${shortcut(`${isMac ? 'Ctrl' : 'Alt'}+${index + 1}`)})`}
      onClick={() => void dispatch({ type: 'space/activate', spaceId: space.id })}
      onContextMenu={(event) => {
        event.preventDefault()
        void showSpaceMenu(space)
      }}
      {...zone}
    >
      {space.icon}
    </button>
  )
}

function DownloadsPanel({ downloads }: { downloads: DownloadState[] }) {
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const close = (event: MouseEvent) => {
      const target = event.target as HTMLElement
      if (!panel.current?.contains(target) && !target.closest('.downloads-anchor')) ui.set({ downloadsOpen: false })
    }
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [])
  return (
    <div className="popover downloads" ref={panel}>
      <div className="popover-header">
        <span>Downloads</span>
        {downloads.some((d) => d.state !== 'progressing') && (
          <button type="button" className="text-button" onClick={() => void dispatch({ type: 'downloads/clear' })}>
            Clear
          </button>
        )}
      </div>
      {downloads.length === 0 && <div className="popover-empty">Files you download appear here.</div>}
      {downloads.map((d) => {
        const percent = d.totalBytes > 0 ? Math.min(100, (d.receivedBytes / d.totalBytes) * 100) : 0
        const status =
          d.state === 'progressing'
            ? `${formatBytes(d.receivedBytes)}${d.totalBytes ? ` of ${formatBytes(d.totalBytes)}` : ''}`
            : d.state === 'completed'
              ? formatBytes(d.totalBytes || d.receivedBytes)
              : d.state === 'cancelled'
                ? 'Cancelled'
                : 'Failed'
        return (
          <div
            key={d.id}
            className={cls('download', d.state)}
            title={d.path}
            onClick={() => void dispatch({ type: d.state === 'completed' ? 'download/open' : 'download/reveal', id: d.id })}
          >
            <div className="download-text">
              <div className="download-name">{d.filename}</div>
              <div className="download-meta">{status}</div>
              {d.state === 'progressing' && (
                <div className="download-bar">
                  <span style={{ width: `${percent}%` }} />
                </div>
              )}
            </div>
            {d.state === 'progressing' ? (
              <IconButton label="Cancel" onClick={stop(() => void dispatch({ type: 'download/cancel', id: d.id }))}>
                <X size={14} />
              </IconButton>
            ) : (
              <IconButton label="Show in Folder" onClick={stop(() => void dispatch({ type: 'download/reveal', id: d.id }))}>
                <FolderOpen size={14} />
              </IconButton>
            )}
          </div>
        )
      })}
    </div>
  )
}

function ResizeHandle({ width }: { width: number }) {
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    const handle = event.currentTarget
    const startX = event.clientX
    handle.setPointerCapture(event.pointerId)
    const move = (e: PointerEvent) => {
      ui.set({ sidebarDragWidth: Math.round(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, width + e.clientX - startX))) })
    }
    const up = () => {
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', up)
      const finalWidth = ui.get().sidebarDragWidth
      if (finalWidth === null) return
      // Keep the dragged width on screen until the saved one comes back.
      void dispatch({ type: 'ui/update', patch: { sidebarWidth: finalWidth } }).then(() =>
        window.setTimeout(() => ui.set({ sidebarDragWidth: null }), 60)
      )
    }
    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', up)
  }
  return <div className="resize-handle" onPointerDown={onPointerDown} />
}
