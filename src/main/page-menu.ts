import { Menu, clipboard, type ContextMenuParams, type MenuItemConstructorOptions, type WebContents } from 'electron'
import { SEARCH_ENGINES, searchUrl } from '../shared/search'
import type { TabId } from '../shared/types'
import type { Browser } from './browser'

const separator: MenuItemConstructorOptions = { type: 'separator' }

/** The right-click menu inside a web page. */
export function showPageMenu(browser: Browser, tabId: TabId, page: WebContents, params: ContextMenuParams): void {
  const items: MenuItemConstructorOptions[] = []
  const engine = browser.state.settings.searchEngine
  const selection = params.selectionText.trim()

  if (params.linkURL) {
    const link = params.linkURL
    items.push(
      { label: 'Open Link in New Tab', click: () => browser.newTab(link, { background: true }) },
      { label: 'Open Link in Split View', click: () => browser.newTab(link, { split: true }) },
      { label: 'Copy Link', click: () => clipboard.writeText(link) },
      separator
    )
  }

  if (params.mediaType === 'image' && params.srcURL) {
    const src = params.srcURL
    items.push(
      { label: 'Open Image in New Tab', click: () => browser.newTab(src, { background: true }) },
      { label: 'Copy Image', click: () => page.copyImageAt(params.x, params.y) },
      { label: 'Copy Image Address', click: () => clipboard.writeText(src) },
      { label: 'Save Image', click: () => page.downloadURL(src) },
      separator
    )
  }

  if (params.isEditable) {
    if (params.misspelledWord) {
      for (const suggestion of params.dictionarySuggestions.slice(0, 5)) {
        items.push({ label: suggestion, click: () => page.replaceMisspelling(suggestion) })
      }
      items.push(
        {
          label: 'Add to Dictionary',
          click: () => page.session.addWordToSpellCheckerDictionary(params.misspelledWord)
        },
        separator
      )
    }
    const flags = params.editFlags
    items.push(
      { label: 'Undo', enabled: flags.canUndo, click: () => page.undo() },
      { label: 'Redo', enabled: flags.canRedo, click: () => page.redo() },
      separator,
      { label: 'Cut', enabled: flags.canCut, click: () => page.cut() },
      { label: 'Copy', enabled: flags.canCopy, click: () => page.copy() },
      { label: 'Paste', enabled: flags.canPaste, click: () => page.paste() },
      { label: 'Select All', enabled: flags.canSelectAll, click: () => page.selectAll() },
      separator
    )
  } else if (selection) {
    const preview = selection.length > 32 ? `${selection.slice(0, 32)}…` : selection
    items.push(
      { label: 'Copy', click: () => page.copy() },
      {
        label: `Search ${SEARCH_ENGINES[engine].name} for “${preview}”`,
        click: () => browser.newTab(searchUrl(engine, selection))
      },
      separator
    )
  }

  if (!params.linkURL && params.mediaType === 'none' && !params.isEditable && !selection) {
    const history = page.navigationHistory
    items.push(
      { label: 'Back', enabled: history.canGoBack(), click: () => history.goBack() },
      { label: 'Forward', enabled: history.canGoForward(), click: () => history.goForward() },
      { label: 'Reload', click: () => browser.reload(tabId) },
      separator,
      { label: 'Copy Page URL', click: () => browser.copyUrl(tabId) },
      separator
    )
  }

  items.push({ label: 'Inspect', click: () => page.inspectElement(params.x, params.y) })
  Menu.buildFromTemplate(items).popup({ window: browser.window?.win, frame: params.frame ?? undefined })
}
