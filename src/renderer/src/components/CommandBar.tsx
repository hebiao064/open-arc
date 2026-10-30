import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ArrowUpRight, Clock, Columns2, Command, Globe, Search } from 'lucide-react'
import { SEARCH_ENGINES, searchUrl } from '../../../shared/search'
import type { AppState, CommandBarMode, HistoryEntry, TabState } from '../../../shared/types'
import { displayHost, resolveInput } from '../../../shared/url'
import { api, dispatch, useAppState } from '../lib/state'
import { closeCommandBar, openCommandBar, openDialog } from '../lib/ui'
import { activeSpace, cls, locateTab, matchesQuery, shortcut, tabTitle, tabUrl } from '../lib/util'
import { Favicon } from './common'

type Item =
  | { kind: 'url'; key: string; url: string; label: string; detail: string }
  | { kind: 'search'; key: string; url: string; label: string; detail: string }
  | { kind: 'history'; key: string; url: string; label: string; detail: string }
  | { kind: 'tab'; key: string; tab: TabState; label: string; detail: string }
  | { kind: 'command'; key: string; label: string; detail: string; run: () => void }

interface Command {
  id: string
  label: string
  keywords?: string
  hint?: string
  run: () => void
}

function commands(state: AppState): Command[] {
  const space = activeSpace(state)
  const tabId = space.activeTabId
  const section = tabId ? locateTab(state, tabId)?.section : undefined
  const forTab = tabId
    ? [
        { id: 'copy-url', label: 'Copy URL', keywords: 'link share', hint: shortcut('Mod+Shift+C'), run: () => void dispatch({ type: 'tab/copyUrl', tabId }) },
        section === 'today'
          ? { id: 'pin', label: 'Pin Tab', hint: shortcut('Mod+D'), run: () => void dispatch({ type: 'tab/pin', tabId }) }
          : { id: 'unpin', label: section === 'favorites' ? 'Remove from Favorites' : 'Unpin Tab', run: () => void dispatch({ type: 'tab/unpin', tabId }) },
        ...(section === 'favorites' ? [] : [{ id: 'favorite', label: 'Add to Favorites', run: () => void dispatch({ type: 'tab/favorite', tabId }) }]),
        { id: 'duplicate', label: 'Duplicate Tab', run: () => void dispatch({ type: 'tab/duplicate', tabId }) },
        { id: 'close', label: 'Close Tab', hint: shortcut('Mod+W'), run: () => void dispatch({ type: 'tab/close', tabId }) },
        { id: 'devtools', label: 'Developer Tools', keywords: 'inspect console', hint: shortcut('Alt+Mod+I'), run: () => void dispatch({ type: 'tab/devtools', tabId }) }
      ]
    : []
  return [
    ...forTab,
    { id: 'split', label: 'Add Split View', keywords: 'side by side pane', hint: shortcut('Ctrl+Shift+='), run: () => openCommandBar('split') },
    { id: 'sidebar', label: 'Toggle Sidebar', hint: shortcut('Mod+S'), run: () => void dispatch({ type: 'ui/update', patch: { sidebarCollapsed: !state.ui.sidebarCollapsed } }) },
    { id: 'reopen', label: 'Reopen Closed Tab', hint: shortcut('Mod+Shift+T'), run: () => void dispatch({ type: 'reopenClosed' }) },
    { id: 'new-space', label: 'New Space', keywords: 'create profile', hint: shortcut('Mod+Shift+N'), run: () => openDialog({ type: 'new-space' }) },
    { id: 'edit-space', label: 'Edit Space', keywords: 'rename color icon', run: () => openDialog({ type: 'edit-space', spaceId: space.id }) },
    ...state.spaces
      .filter((s) => s.id !== space.id)
      .map((s) => ({ id: `space:${s.id}`, label: `Switch to ${s.name}`, keywords: 'space go', run: () => void dispatch({ type: 'space/activate', spaceId: s.id }) })),
    { id: 'clear-today', label: 'Archive Today Tabs', keywords: 'clear close all', run: () => void dispatch({ type: 'space/clearToday', spaceId: space.id }) },
    { id: 'archive', label: 'Archived Tabs', keywords: 'closed history', hint: shortcut('Mod+Shift+A'), run: () => openDialog({ type: 'archive' }) },
    { id: 'settings', label: 'Settings', keywords: 'preferences search engine theme', hint: shortcut('Mod+,'), run: () => openDialog({ type: 'settings' }) },
    {
      id: 'clear-history',
      label: 'Clear Browsing History',
      run: () => {
        if (window.confirm('Clear all browsing history?')) void dispatch({ type: 'history/clear' })
      }
    }
  ]
}

function buildItems(query: string, unchanged: boolean, state: AppState, history: HistoryEntry[], remote: string[]): Item[] {
  const text = query.trim()
  const space = activeSpace(state)
  const tabs = Object.values(state.tabs).sort((a, b) => b.lastActiveAt - a.lastActiveAt)
  const tabItem = (tab: TabState): Item => ({ kind: 'tab', key: `tab:${tab.id}`, tab, label: tabTitle(tab), detail: displayHost(tabUrl(tab)) })

  if (!text || unchanged) {
    const items: Item[] = []
    if (text) items.push({ kind: 'url', key: 'current', url: text, label: text, detail: 'Reload' })
    return items.concat(tabs.filter((tab) => tab.id !== space.activeTabId).slice(0, 6).map(tabItem))
  }

  const engine = SEARCH_ENGINES[state.settings.searchEngine]
  const resolved = resolveInput(text, engine.id)
  const items: Item[] = []
  const search: Item = { kind: 'search', key: 'search', url: searchUrl(engine.id, text), label: text, detail: `Search ${engine.name}` }
  if (resolved && !resolved.isSearch) items.push({ kind: 'url', key: 'url', url: resolved.url, label: text, detail: 'Open' }, search)
  else items.push(search)

  const openTabs = tabs.filter((tab) => matchesQuery(text, tabTitle(tab), tabUrl(tab))).slice(0, 3)
  items.push(...openTabs.map(tabItem))
  const cmds = commands(state).filter((c) => matchesQuery(text, c.label, c.keywords ?? '')).slice(0, 3)
  items.push(...cmds.map((c): Item => ({ kind: 'command', key: `cmd:${c.id}`, label: c.label, detail: c.hint ?? '', run: c.run })))

  const shown = new Set(openTabs.map(tabUrl))
  items.push(
    ...history
      .filter((entry) => !shown.has(entry.url))
      .slice(0, 4)
      .map((entry): Item => ({ kind: 'history', key: `h:${entry.url}`, url: entry.url, label: entry.title || displayHost(entry.url), detail: displayHost(entry.url) }))
  )
  items.push(
    ...remote
      .filter((s) => s.toLowerCase() !== text.toLowerCase())
      .slice(0, 4)
      .map((s): Item => ({ kind: 'search', key: `s:${s}`, url: searchUrl(engine.id, s), label: s, detail: '' }))
  )
  return items
}

const PLACEHOLDERS: Record<CommandBarMode, string> = {
  new: 'Search or enter address…',
  current: 'Search or enter address…',
  split: 'Open in Split View…'
}

export function CommandBar({ mode }: { mode: CommandBarMode }) {
  const state = useAppState()
  const space = activeSpace(state)
  const active = space.activeTabId ? state.tabs[space.activeTabId] : undefined
  const initial = useRef(mode === 'current' && active ? tabUrl(active) : '').current
  const [query, setQuery] = useState(initial)
  const [selected, setSelected] = useState(0)
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [remote, setRemote] = useState<string[]>([])
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const unchanged = mode === 'current' && query === initial

  useEffect(() => {
    api.focusUI()
    input.current?.focus()
    input.current?.select()
  }, [])

  useEffect(() => {
    setSelected(0)
    const text = query.trim()
    if (!text || unchanged) {
      setHistory([])
      setRemote([])
      return
    }
    let stale = false
    void api.searchHistory(text, 6).then((entries) => !stale && setHistory(entries))
    const timer = window.setTimeout(() => void api.suggest(text).then((suggestions) => !stale && setRemote(suggestions)), 120)
    return () => {
      stale = true
      window.clearTimeout(timer)
    }
  }, [query, unchanged])

  const items = useMemo(() => buildItems(query, unchanged, state, history, remote), [query, unchanged, state, history, remote])
  const current = items[Math.min(selected, items.length - 1)]

  useEffect(() => {
    list.current?.querySelector('.result.selected')?.scrollIntoView({ block: 'nearest' })
  }, [selected])

  const open = (url: string) => {
    if (mode === 'current' && active) void dispatch({ type: 'tab/navigate', tabId: active.id, url })
    else void dispatch({ type: 'tab/new', url, split: mode === 'split' })
  }
  const choose = (item: Item | undefined) => {
    if (!item) return
    closeCommandBar()
    if (item.kind === 'tab') {
      if (mode === 'split') void dispatch({ type: 'tab/splitWithActive', tabId: item.tab.id })
      else void dispatch({ type: 'tab/activate', tabId: item.tab.id })
    } else if (item.kind === 'command') item.run()
    else open(item.url)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const down = event.key === 'ArrowDown' || (event.ctrlKey && event.key === 'n')
    const up = event.key === 'ArrowUp' || (event.ctrlKey && event.key === 'p')
    if (down || up) {
      event.preventDefault()
      if (items.length) setSelected((i) => (Math.min(i, items.length - 1) + (down ? 1 : items.length - 1)) % items.length)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      choose(current)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      closeCommandBar()
    }
  }

  return (
    <div className="command-layer" onMouseDown={(event) => event.target === event.currentTarget && closeCommandBar()}>
      <div className="command-bar" role="dialog" aria-label="Command bar">
        <div className="command-input-row">
          <Search size={18} className="command-input-icon" />
          <input
            ref={input}
            className="command-input"
            value={query}
            placeholder={PLACEHOLDERS[mode]}
            spellCheck={false}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onKeyDown}
          />
          {mode === 'split' && (
            <span className="command-badge">
              <Columns2 size={12} /> Split View
            </span>
          )}
        </div>
        {items.length > 0 && (
          <div className="command-results" ref={list}>
            {items.map((item, index) => (
              <Result key={item.key} item={item} selected={item === current} onHover={() => setSelected(index)} onChoose={() => choose(item)} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function Result({ item, selected, onHover, onChoose }: { item: Item; selected: boolean; onHover: () => void; onChoose: () => void }) {
  let icon: ReactNode
  let action: string | undefined
  switch (item.kind) {
    case 'tab':
      icon = <Favicon tab={item.tab} size={16} />
      action = 'Switch to Tab'
      break
    case 'url':
      icon = <Globe size={15} />
      break
    case 'search':
      icon = <Search size={15} />
      break
    case 'history':
      icon = <Clock size={15} />
      break
    case 'command':
      icon = <Command size={15} />
      break
  }
  const hint = item.kind === 'command' ? item.detail : undefined
  return (
    <div
      className={cls('result', selected && 'selected')}
      onMouseMove={selected ? undefined : onHover}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onChoose}
    >
      <span className="result-icon">{icon}</span>
      <span className="result-label">{item.label}</span>
      {item.kind !== 'command' && item.detail && <span className="result-detail">{item.detail}</span>}
      <span className="result-end">
        {hint && <kbd>{hint}</kbd>}
        {action && (
          <span className="result-action">
            {action} <ArrowUpRight size={12} />
          </span>
        )}
      </span>
    </div>
  )
}
