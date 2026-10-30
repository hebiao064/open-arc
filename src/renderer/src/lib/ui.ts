import { useSyncExternalStore } from 'react'
import type { CommandBarMode } from '../../../shared/types'

export type Dialog =
  | { type: 'new-space' }
  | { type: 'edit-space'; spaceId: string }
  | { type: 'settings' }
  | { type: 'archive' }

/** State that only the UI cares about: overlays, panels and in-progress gestures. */
export interface UIStore {
  commandBar: { mode: CommandBarMode; id: number } | null
  dialog: Dialog | null
  findOpen: boolean
  /** Bumped to refocus the find field when ⌘F is pressed again. */
  findFocus: number
  /** The collapsed sidebar is temporarily shown over the page. */
  peek: boolean
  downloadsOpen: boolean
  renamingTabId: string | null
  toasts: Array<{ id: number; message: string }>
  /** Sidebar width while its edge is being dragged. */
  sidebarDragWidth: number | null
}

let state: UIStore = {
  commandBar: null,
  dialog: null,
  findOpen: false,
  findFocus: 0,
  peek: false,
  downloadsOpen: false,
  renamingTabId: null,
  toasts: [],
  sidebarDragWidth: null
}
const listeners = new Set<() => void>()

export const ui = {
  get: () => state,
  set(patch: Partial<UIStore> | ((current: UIStore) => Partial<UIStore>)) {
    state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) }
    for (const listener of listeners) listener()
  },
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }
}

export function useUI<T>(select: (store: UIStore) => T): T {
  return useSyncExternalStore(ui.subscribe, () => select(state))
}

let nextId = 1

export function openCommandBar(mode: CommandBarMode) {
  ui.set({ commandBar: { mode, id: nextId++ }, downloadsOpen: false })
}

export function closeCommandBar() {
  ui.set({ commandBar: null })
}

export function openDialog(dialog: Dialog) {
  ui.set({ dialog, commandBar: null, downloadsOpen: false })
}

export function toast(message: string) {
  const id = nextId++
  ui.set((current) => ({ toasts: [...current.toasts.slice(-2), { id, message }] }))
  setTimeout(() => ui.set((current) => ({ toasts: current.toasts.filter((t) => t.id !== id) })), 2200)
}

const findSteps = new EventTarget()

export function openFind() {
  ui.set((current) => ({ findOpen: true, findFocus: current.findFocus + 1 }))
}

/** ⌘G and ⇧⌘G: opens the find bar if needed, otherwise moves between matches. */
export function stepFind(forward: boolean) {
  if (!ui.get().findOpen) openFind()
  else findSteps.dispatchEvent(new CustomEvent('step', { detail: forward }))
}

export function onFindStep(listener: (forward: boolean) => void): () => void {
  const handler = (event: Event) => listener((event as CustomEvent<boolean>).detail)
  findSteps.addEventListener('step', handler)
  return () => findSteps.removeEventListener('step', handler)
}
