import { Menu, ipcMain, type IpcMainEvent, type IpcMainInvokeEvent, type MenuItemConstructorOptions } from 'electron'
import { IPC } from '../shared/api'
import type { Action, MenuItemSpec, Viewport } from '../shared/types'
import type { Browser } from './browser'
import { fetchSuggestions } from './suggest'

/** Wires the UI renderer's API (see shared/api.ts). Messages from any other sender are ignored. */
export function registerIpc(browser: Browser): void {
  const fromUI = (event: IpcMainEvent | IpcMainInvokeEvent) => event.sender === browser.window?.win.webContents

  ipcMain.handle(IPC.getState, (event) => (fromUI(event) ? browser.store.snapshot() : null))
  ipcMain.handle(IPC.dispatch, (event, action: Action) => {
    if (fromUI(event) && action && typeof action.type === 'string') browser.dispatch(action)
  })
  ipcMain.on(IPC.viewport, (event, viewport: Viewport) => {
    if (fromUI(event) && viewport) browser.window?.setViewport(viewport)
  })
  ipcMain.handle(IPC.capture, (event) => (fromUI(event) ? (browser.window?.capture() ?? []) : []))
  ipcMain.handle(IPC.searchHistory, (event, query: unknown, limit: unknown) =>
    fromUI(event) ? browser.history.search(String(query), typeof limit === 'number' ? limit : undefined) : []
  )
  ipcMain.handle(IPC.suggest, (event, query: unknown) => {
    const { settings } = browser.state
    return fromUI(event) && settings.searchSuggestions ? fetchSuggestions(settings.searchEngine, String(query)) : []
  })
  ipcMain.handle(IPC.menu, (event, items: MenuItemSpec[]) => (fromUI(event) && Array.isArray(items) ? popup(browser, items) : null))
  ipcMain.on(IPC.find, (event, text: unknown, options?: { forward?: boolean; newSearch?: boolean }) => {
    if (fromUI(event)) browser.find(String(text), { forward: options?.forward !== false, newSearch: !!options?.newSearch })
  })
  ipcMain.on(IPC.stopFind, (event) => {
    if (fromUI(event)) browser.stopFind()
  })
  ipcMain.on(IPC.focusActiveTab, (event) => {
    const tabId = browser.activeTabId()
    if (fromUI(event) && tabId) browser.window?.focusTab(tabId)
  })
  ipcMain.on(IPC.focusUI, (event) => {
    if (fromUI(event)) browser.window?.focusUI()
  })
}

function popup(browser: Browser, items: MenuItemSpec[]): Promise<string | null> {
  return new Promise((resolve) => {
    const build = (specs: MenuItemSpec[]): MenuItemConstructorOptions[] =>
      specs.map((spec) =>
        spec.type === 'separator'
          ? { type: 'separator' }
          : {
              label: spec.label,
              enabled: spec.enabled ?? true,
              ...(spec.type === 'checkbox' ? { type: 'checkbox' as const, checked: !!spec.checked } : {}),
              ...(spec.submenu ? { submenu: build(spec.submenu) } : {}),
              click: spec.id ? () => resolve(spec.id!) : undefined
            }
      )
    // A click can be delivered after the menu reports it closed, so give it a moment.
    Menu.buildFromTemplate(build(items)).popup({
      window: browser.window?.win,
      callback: () => setTimeout(() => resolve(null), 150)
    })
  })
}
