import type { AppState, Space, SplitGroup, TabId, TabSection, TabState } from '../../../shared/types'
import { displayHost } from '../../../shared/url'
import { api } from './state'

export const isMac = api.platform === 'darwin'

export function cls(...names: Array<string | false | null | undefined>): string {
  return names.filter(Boolean).join(' ')
}

/** Formats "Mod+Shift+C" as ⇧⌘C on macOS and Ctrl+Shift+C elsewhere. */
export function shortcut(spec: string): string {
  const parts = spec.split('+')
  const key = parts.pop()!
  if (!isMac) return [...parts.map((part) => (part === 'Mod' ? 'Ctrl' : part)), key].join('+')
  const symbols: Record<string, string> = { Ctrl: '⌃', Alt: '⌥', Shift: '⇧', Mod: '⌘' }
  return ['Ctrl', 'Alt', 'Shift', 'Mod'].filter((m) => parts.includes(m)).map((m) => symbols[m]).join('') + key
}

export function activeSpace(state: AppState): Space {
  return state.spaces.find((space) => space.id === state.activeSpaceId) ?? state.spaces[0]
}

/** The address a tab shows: the failed URL while its error page is up. */
export function tabUrl(tab: TabState): string {
  return tab.error?.url ?? tab.url
}

export function tabTitle(tab: TabState): string {
  return tab.customTitle || tab.title || displayHost(tabUrl(tab))
}

export function locateTab(state: AppState, tabId: TabId): { section: TabSection; space: Space | null } | null {
  if (state.favorites.includes(tabId)) return { section: 'favorites', space: null }
  for (const space of state.spaces) {
    if (space.pinned.includes(tabId)) return { section: 'pinned', space }
    if (space.today.includes(tabId)) return { section: 'today', space }
  }
  return null
}

export type Row = { kind: 'tab'; tabId: TabId } | { kind: 'split'; group: SplitGroup; tabIds: TabId[] }

/** Groups a sidebar list into rows; the tabs of a split view share one row. */
export function rowsFor(ids: TabId[], state: AppState): Row[] {
  const rows: Row[] = []
  const seen = new Set<string>()
  for (const id of ids) {
    const tab = state.tabs[id]
    if (!tab) continue
    const group = tab.splitId ? state.splits[tab.splitId] : undefined
    if (!group) {
      rows.push({ kind: 'tab', tabId: id })
      continue
    }
    if (seen.has(group.id)) continue
    seen.add(group.id)
    rows.push({ kind: 'split', group, tabIds: group.tabIds.filter((member) => ids.includes(member)) })
  }
  return rows
}

/** True when every word of the query appears in one of the fields. */
export function matchesQuery(query: string, ...fields: string[]): boolean {
  const haystack = fields.join(' ').toLowerCase()
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((term) => haystack.includes(term))
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`
}

export function timeAgo(time: number): string {
  const minutes = Math.round((Date.now() - time) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.round(hours / 24)
  return days === 1 ? 'yesterday' : `${days} days ago`
}

export const stop =
  (run: () => void) =>
  (event: { stopPropagation(): void }): void => {
    event.stopPropagation()
    run()
  }
