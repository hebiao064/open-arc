import { useSyncExternalStore, type DragEvent } from 'react'

const TAB_TYPE = 'application/x-openarc-tab'

export interface DraggedTab {
  tabId: string
  /** A split view row, which moves as a unit. */
  group: boolean
}

export interface DropPayload {
  tabId?: string
  url?: string
}

let dragged: DraggedTab | null = null
let over: { zone: string; beforeId: string | null } | null = null
const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useDragged(): DraggedTab | null {
  return useSyncExternalStore(subscribe, () => dragged)
}

/** Where a drag is hovering inside `zone`, or null if it isn't over that zone. */
export function useDropTarget(zone: string): { beforeId: string | null } | null {
  return useSyncExternalStore(subscribe, () => (over?.zone === zone ? over : null))
}

export function dragSource(tabId: string, url: string, group = false) {
  return {
    draggable: true,
    onDragStart(event: DragEvent) {
      event.dataTransfer.effectAllowed = 'copyMove'
      event.dataTransfer.setData(TAB_TYPE, tabId)
      // Lets a tab be dropped into other apps as a link.
      if (url) {
        event.dataTransfer.setData('text/uri-list', url)
        event.dataTransfer.setData('text/plain', url)
      }
      dragged = { tabId, group }
      emit()
    },
    onDragEnd() {
      dragged = null
      over = null
      emit()
    }
  }
}

/** Index of the item the pointer is before, by item midpoints. Items carry `data-drop-id`. */
function beforeIdAt(container: HTMLElement, x: number, y: number, layout: 'list' | 'grid'): string | null {
  for (const item of container.querySelectorAll<HTMLElement>(':scope > [data-drop-id]')) {
    const rect = item.getBoundingClientRect()
    const before =
      layout === 'list'
        ? y < rect.top + rect.height / 2
        : y < rect.top || (y < rect.bottom && x < rect.left + rect.width / 2)
    if (before) return item.dataset.dropId!
  }
  return null
}

function droppedUrl(event: DragEvent): string | undefined {
  const list = event.dataTransfer.getData('text/uri-list') || event.dataTransfer.getData('text/plain')
  const url = list
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line && !line.startsWith('#'))
  return url && /^https?:\/\//i.test(url) ? url : undefined
}

/**
 * Makes an element accept dropped tabs (reordered via `beforeId`) and links from other apps.
 * `accept` can refuse some tabs, e.g. split views over favorites.
 */
export function dropZone(
  zone: string,
  layout: 'list' | 'grid',
  onDrop: (beforeId: string | null, payload: DropPayload) => void,
  accept: (tab: DraggedTab | null) => boolean = () => true
) {
  return {
    onDragOver(event: DragEvent<HTMLElement>) {
      const types = event.dataTransfer.types
      const internal = types.includes(TAB_TYPE)
      if (!internal && !types.includes('text/uri-list')) return
      if (internal && !accept(dragged)) return
      event.preventDefault()
      event.dataTransfer.dropEffect = internal ? 'move' : 'copy'
      const beforeId = beforeIdAt(event.currentTarget, event.clientX, event.clientY, layout)
      if (over?.zone !== zone || over.beforeId !== beforeId) {
        over = { zone, beforeId }
        emit()
      }
    },
    onDragLeave(event: DragEvent<HTMLElement>) {
      if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
      if (over?.zone === zone) {
        over = null
        emit()
      }
    },
    onDrop(event: DragEvent<HTMLElement>) {
      event.preventDefault()
      const beforeId = beforeIdAt(event.currentTarget, event.clientX, event.clientY, layout)
      const tabId = event.dataTransfer.getData(TAB_TYPE)
      const url = tabId ? undefined : droppedUrl(event)
      dragged = null
      over = null
      emit()
      if (tabId) onDrop(beforeId, { tabId })
      else if (url) onDrop(beforeId, { url })
    }
  }
}
