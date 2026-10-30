import { useEffect, useState } from 'react'
import { Minus, Undo2, Volume2, VolumeX, X } from 'lucide-react'
import type { AppState, TabSection, TabState } from '../../../shared/types'
import { samePage } from '../../../shared/url'
import { dragSource } from '../lib/dnd'
import { showSplitMenu, showTabMenu } from '../lib/menus'
import { api, dispatch } from '../lib/state'
import { ui, useUI } from '../lib/ui'
import { cls, stop, tabTitle, tabUrl, type Row } from '../lib/util'
import { Favicon, IconButton } from './common'

/** Activating from the sidebar also closes a peeked sidebar, so the page shows. */
export function activate(tabId: string) {
  ui.set({ peek: false })
  void dispatch({ type: 'tab/activate', tabId })
}

function RenameField({ tab }: { tab: TabState }) {
  const [value, setValue] = useState(tab.customTitle || tab.title)
  useEffect(() => api.focusUI(), [])
  const finish = (save: boolean) => {
    if (save) void dispatch({ type: 'tab/rename', tabId: tab.id, title: value })
    ui.set({ renamingTabId: null })
  }
  return (
    <input
      className="rename-field"
      autoFocus
      value={value}
      onFocus={(event) => event.target.select()}
      onChange={(event) => setValue(event.target.value)}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key === 'Enter') finish(true)
        if (event.key === 'Escape') finish(false)
      }}
      onBlur={() => finish(true)}
    />
  )
}

export function TabRow({
  tab,
  section,
  active,
  dropBefore
}: {
  tab: TabState
  section: TabSection
  active: boolean
  dropBefore: boolean
}) {
  const renaming = useUI((store) => store.renamingTabId === tab.id)
  const title = tabTitle(tab)
  const drifted = section === 'pinned' && !!tab.pinnedUrl && !samePage(tabUrl(tab), tab.pinnedUrl)
  const closable = section === 'today' || tab.loaded
  return (
    <div
      className={cls('tab-row', active && 'active', dropBefore && 'drop-before', tab.crashed && 'crashed')}
      data-drop-id={tab.id}
      title={title}
      {...dragSource(tab.id, tabUrl(tab))}
      onClick={() => activate(tab.id)}
      onMouseDown={(event) => event.button === 1 && event.preventDefault()}
      onAuxClick={(event) => event.button === 1 && void dispatch({ type: 'tab/close', tabId: tab.id })}
      onDoubleClick={() => section !== 'today' && ui.set({ renamingTabId: tab.id })}
      onContextMenu={(event) => {
        event.preventDefault()
        void showTabMenu(tab, section)
      }}
    >
      <Favicon tab={tab} />
      {renaming ? <RenameField tab={tab} /> : <span className="tab-title">{title}</span>}
      <div className="tab-actions">
        {(tab.audible || tab.muted) && (
          <IconButton
            label={tab.muted ? 'Unmute Tab' : 'Mute Tab'}
            className="tab-action audio"
            onClick={stop(() => void dispatch({ type: 'tab/toggleMute', tabId: tab.id }))}
          >
            {tab.muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
          </IconButton>
        )}
        {drifted && (
          <IconButton
            label="Back to Pinned Page"
            className="tab-action"
            onClick={stop(() => void dispatch({ type: 'tab/resetPinned', tabId: tab.id }))}
          >
            <Undo2 size={13} />
          </IconButton>
        )}
        {closable && (
          <IconButton
            label={section === 'today' ? 'Close Tab' : 'Unload Tab'}
            className="tab-action close"
            onClick={stop(() => void dispatch({ type: 'tab/close', tabId: tab.id }))}
          >
            {section === 'today' ? <X size={13} /> : <Minus size={13} />}
          </IconButton>
        )}
      </div>
    </div>
  )
}

/** One sidebar row for all the tabs of a split view. */
export function SplitRow({
  row,
  state,
  section,
  activeId,
  dropBefore
}: {
  row: Extract<Row, { kind: 'split' }>
  state: AppState
  section: TabSection
  activeId: string | null
  dropBefore: boolean
}) {
  const tabs = row.tabIds.map((id) => state.tabs[id]).filter(Boolean)
  const first = tabs[0]
  if (!first) return null
  return (
    <div
      className={cls('split-row', activeId !== null && row.tabIds.includes(activeId) && 'active', dropBefore && 'drop-before')}
      data-drop-id={first.id}
      {...dragSource(first.id, '', true)}
      onContextMenu={(event) => {
        event.preventDefault()
        void showSplitMenu(row.group.id)
      }}
    >
      {tabs.map((tab) => (
        <div
          key={tab.id}
          className={cls('split-cell', tab.id === activeId && 'focused')}
          title={tabTitle(tab)}
          onClick={() => activate(tab.id)}
          onContextMenu={(event) => {
            event.preventDefault()
            event.stopPropagation()
            void showTabMenu(tab, section)
          }}
        >
          <Favicon tab={tab} size={14} />
          <span className="split-title">{tabTitle(tab)}</span>
        </div>
      ))}
    </div>
  )
}
