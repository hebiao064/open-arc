import { Menu, app, type MenuItemConstructorOptions } from 'electron'
import type { TabId, UICommand } from '../shared/types'
import type { Browser } from './browser'

const isMac = process.platform === 'darwin'

/** The application menu. It also defines the keyboard shortcuts, which work even when a page has focus. */
export function buildAppMenu(browser: Browser): Menu {
  const withTab = (run: (tabId: TabId) => void) => () => {
    const tabId = browser.activeTabId()
    if (tabId) run(tabId)
  }
  // Commands that open UI (command bar, dialogs) move keyboard focus to the UI first.
  const ui = (command: UICommand, focus = true) => () => browser.sendToUI(command, focus)
  // Shortcuts that shouldn't clutter the menus.
  const hidden = (item: MenuItemConstructorOptions): MenuItemConstructorOptions => ({
    ...item,
    visible: false,
    acceleratorWorksWhenHidden: true
  })
  const spaceKey = isMac ? 'Ctrl' : 'Alt'
  const separator: MenuItemConstructorOptions = { type: 'separator' }

  const template: MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' },
              separator,
              { label: 'Settings…', accelerator: 'Cmd+,', click: ui({ type: 'dialog', dialog: 'settings' }) },
              separator,
              { role: 'services' },
              separator,
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              separator,
              { role: 'quit' }
            ]
          } satisfies MenuItemConstructorOptions
        ]
      : []),
    {
      label: 'File',
      submenu: [
        { label: 'New Tab', accelerator: 'CmdOrCtrl+T', click: ui({ type: 'command-bar', mode: 'new' }) },
        { label: 'Open Location…', accelerator: 'CmdOrCtrl+L', click: ui({ type: 'command-bar', mode: 'current' }) },
        { label: 'New Space…', accelerator: 'CmdOrCtrl+Shift+N', click: ui({ type: 'dialog', dialog: 'new-space' }) },
        separator,
        { label: 'Close Tab', accelerator: 'CmdOrCtrl+W', click: withTab((id) => browser.closeTab(id)) },
        { label: 'Reopen Closed Tab', accelerator: 'CmdOrCtrl+Shift+T', click: () => browser.reopenClosed() },
        ...(isMac
          ? []
          : [
              separator,
              { label: 'Settings', accelerator: 'Ctrl+,', click: ui({ type: 'dialog', dialog: 'settings' }) },
              separator,
              { role: 'quit' } satisfies MenuItemConstructorOptions
            ])
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        separator,
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'pasteAndMatchStyle' },
        { role: 'selectAll' },
        separator,
        { label: 'Copy URL', accelerator: 'CmdOrCtrl+Shift+C', click: () => browser.copyUrl() },
        separator,
        { label: 'Find…', accelerator: 'CmdOrCtrl+F', click: ui({ type: 'find', action: 'open' }) },
        { label: 'Find Next', accelerator: 'CmdOrCtrl+G', click: ui({ type: 'find', action: 'next' }, false) },
        { label: 'Find Previous', accelerator: 'CmdOrCtrl+Shift+G', click: ui({ type: 'find', action: 'previous' }, false) }
      ]
    },
    {
      label: 'View',
      submenu: [
        { label: 'Toggle Sidebar', accelerator: 'CmdOrCtrl+S', click: () => browser.toggleSidebar() },
        separator,
        { label: 'Reload Page', accelerator: 'CmdOrCtrl+R', click: withTab((id) => browser.reload(id)) },
        { label: 'Reload Ignoring Cache', accelerator: 'CmdOrCtrl+Shift+R', click: withTab((id) => browser.reload(id, true)) },
        separator,
        { label: 'Actual Size', accelerator: 'CmdOrCtrl+0', click: () => browser.zoom(0) },
        { label: 'Zoom In', accelerator: 'CmdOrCtrl+Plus', click: () => browser.zoom(1) },
        hidden({ label: 'Zoom In', accelerator: 'CmdOrCtrl+=', click: () => browser.zoom(1) }),
        { label: 'Zoom Out', accelerator: 'CmdOrCtrl+-', click: () => browser.zoom(-1) },
        separator,
        { role: 'togglefullscreen' },
        separator,
        {
          label: 'Developer Tools',
          accelerator: isMac ? 'Alt+Cmd+I' : 'Ctrl+Shift+I',
          click: withTab((id) => browser.views.webContents(id)?.toggleDevTools())
        },
        {
          label: 'Developer Tools for Open Arc',
          click: () => browser.window?.win.webContents.openDevTools({ mode: 'detach' })
        }
      ]
    },
    {
      label: 'Tabs',
      submenu: [
        { label: 'Back', accelerator: 'CmdOrCtrl+[', click: withTab((id) => browser.goBack(id)) },
        { label: 'Forward', accelerator: 'CmdOrCtrl+]', click: withTab((id) => browser.goForward(id)) },
        separator,
        { label: 'Pin or Unpin Tab', accelerator: 'CmdOrCtrl+D', click: withTab((id) => browser.togglePin(id)) },
        { label: 'Duplicate Tab', click: withTab((id) => browser.duplicate(id)) },
        { label: 'Add Split View…', accelerator: 'Ctrl+Shift+=', click: ui({ type: 'command-bar', mode: 'split' }) },
        separator,
        { label: 'Next Tab', accelerator: 'Ctrl+Tab', click: () => browser.cycleTab(1) },
        { label: 'Previous Tab', accelerator: 'Ctrl+Shift+Tab', click: () => browser.cycleTab(-1) },
        hidden({ label: 'Next Tab', accelerator: 'Alt+CmdOrCtrl+Down', click: () => browser.cycleTab(1) }),
        hidden({ label: 'Previous Tab', accelerator: 'Alt+CmdOrCtrl+Up', click: () => browser.cycleTab(-1) }),
        ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) =>
          hidden({ label: `Tab ${n}`, accelerator: `CmdOrCtrl+${n}`, click: () => browser.activateIndex(n) })
        ),
        hidden({ label: 'Last Tab', accelerator: 'CmdOrCtrl+9', click: () => browser.activateIndex(9) })
      ]
    },
    {
      label: 'Spaces',
      submenu: [
        { label: 'Next Space', accelerator: 'Alt+CmdOrCtrl+Right', click: () => browser.cycleSpace(1) },
        { label: 'Previous Space', accelerator: 'Alt+CmdOrCtrl+Left', click: () => browser.cycleSpace(-1) },
        ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) =>
          hidden({ label: `Space ${n}`, accelerator: `${spaceKey}+${n}`, click: () => browser.activateSpaceIndex(n) })
        ),
        separator,
        { label: 'New Space…', click: ui({ type: 'dialog', dialog: 'new-space' }) },
        { label: 'Archived Tabs…', accelerator: 'CmdOrCtrl+Shift+A', click: ui({ type: 'dialog', dialog: 'archive' }) }
      ]
    },
    { role: 'windowMenu' }
  ]
  return Menu.buildFromTemplate(template)
}
