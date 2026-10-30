import type { Rect, SplitGroup, TabId } from './types'

export const PANE_GAP = 8
export const PANE_RADIUS = 10
export const MAX_SPLIT_PANES = 4

export interface PaneSet {
  tabIds: TabId[]
  sizes: number[]
  splitId: string | null
}

/** The tabs on screen: the active tab, or every tab of its split view. */
export function visiblePanes(
  activeTabId: TabId | null,
  tabs: Record<TabId, { splitId: string | null }>,
  splits: Record<string, SplitGroup>
): PaneSet {
  const tab = activeTabId ? tabs[activeTabId] : undefined
  if (!activeTabId || !tab) return { tabIds: [], sizes: [], splitId: null }
  const group = tab.splitId ? splits[tab.splitId] : undefined
  if (group && group.tabIds.length > 1 && group.tabIds.includes(activeTabId)) {
    return { tabIds: group.tabIds, sizes: group.sizes, splitId: group.id }
  }
  return { tabIds: [activeTabId], sizes: [1], splitId: null }
}

/**
 * Splits `area` into side-by-side panes. The main process uses this to place web views and the UI
 * uses it to draw the frames behind them, so both must agree on rounding.
 */
export function paneRects(area: Rect, sizes: number[], gap = PANE_GAP): Rect[] {
  if (sizes.length === 0) return []
  const total = sizes.reduce((sum, size) => sum + size, 0) || 1
  const available = Math.max(0, area.width - gap * (sizes.length - 1))
  const rects: Rect[] = []
  let x = area.x
  sizes.forEach((size, i) => {
    const last = i === sizes.length - 1
    const width = last ? area.x + area.width - x : Math.round((available * size) / total)
    rects.push({ x, y: area.y, width: Math.max(0, width), height: Math.max(0, area.height) })
    x += width + gap
  })
  return rects
}

export function equalSizes(count: number): number[] {
  return Array.from({ length: count }, () => 1 / count)
}
