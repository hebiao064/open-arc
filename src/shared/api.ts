import type {
  Action,
  AppState,
  HistoryEntry,
  MenuItemSpec,
  PaneCapture,
  UICommand,
  Viewport
} from './types'

/** The bridge the preload script exposes to the UI as `window.openArc`. */
export interface OpenArcAPI {
  platform: string
  getState(): Promise<AppState>
  onState(listener: (state: AppState) => void): () => void
  onCommand(listener: (command: UICommand) => void): () => void
  dispatch(action: Action): Promise<void>
  setViewport(viewport: Viewport): void
  /** Screenshots of the visible tabs, shown in their place while an overlay is open. */
  capture(): Promise<PaneCapture[]>
  searchHistory(query: string, limit?: number): Promise<HistoryEntry[]>
  suggest(query: string): Promise<string[]>
  /** Shows a native menu and resolves with the chosen item's id, or null. */
  showMenu(items: MenuItemSpec[]): Promise<string | null>
  /** `newSearch` starts over (the text changed); otherwise moves to the next or previous match. */
  find(text: string, options: { forward: boolean; newSearch: boolean }): void
  stopFind(): void
  focusActiveTab(): void
  /** Moves keyboard focus from the page to the UI, for fields that need typing. */
  focusUI(): void
}

export const IPC = {
  getState: 'state:get',
  state: 'state:changed',
  command: 'ui:command',
  dispatch: 'browser:dispatch',
  viewport: 'ui:viewport',
  capture: 'ui:capture',
  searchHistory: 'history:search',
  suggest: 'search:suggest',
  menu: 'ui:menu',
  find: 'find:start',
  stopFind: 'find:stop',
  focusActiveTab: 'tab:focus-active',
  focusUI: 'ui:focus'
} as const
