import type { MenuItemSpec, Space, TabSection, TabState } from '../../../shared/types'
import { samePage } from '../../../shared/url'
import { api, dispatch, getState } from './state'
import { openDialog, ui } from './ui'
import { activeSpace, locateTab, tabUrl } from './util'

const separator: MenuItemSpec = { type: 'separator' }

export async function showTabMenu(tab: TabState, section: TabSection): Promise<void> {
  const state = getState()
  const home = locateTab(state, tab.id)?.space ?? activeSpace(state)
  const otherSpaces = state.spaces.filter((space) => space.id !== home.id)
  const isActive = activeSpace(state).activeTabId === tab.id
  const drifted = !!tab.pinnedUrl && !samePage(tabUrl(tab), tab.pinnedUrl)

  const items: MenuItemSpec[] = []
  if (section === 'today') items.push({ id: 'pin', label: 'Pin Tab' })
  if (section === 'pinned') items.push({ id: 'unpin', label: 'Unpin Tab' })
  if (section === 'favorites') items.push({ id: 'unpin', label: 'Remove from Favorites' })
  else items.push({ id: 'favorite', label: 'Add to Favorites' })
  if (section !== 'today') items.push({ id: 'rename', label: 'Rename…' })
  if (section !== 'today' && drifted) items.push({ id: 'reset', label: 'Back to Pinned Page' })
  items.push(separator)
  if (section !== 'favorites' && !isActive) items.push({ id: 'split', label: 'Open in Split View' })
  if (tab.splitId) items.push({ id: 'separate', label: 'Separate Split View' })
  items.push({ id: 'duplicate', label: 'Duplicate' }, { id: 'copy', label: 'Copy Link' })
  if (section !== 'favorites' && otherSpaces.length > 0) {
    items.push({
      label: 'Move to Space',
      submenu: otherSpaces.map((space) => ({ id: `move:${space.id}`, label: `${space.icon}  ${space.name}` }))
    })
  }
  items.push(separator)
  if (section !== 'today' && tab.loaded) items.push({ id: 'unload', label: 'Unload Tab' })
  if (section === 'today') items.push({ id: 'close', label: 'Close Tab' })
  else items.push({ id: 'delete', label: section === 'pinned' ? 'Delete Pinned Tab' : 'Delete Favorite' })

  const choice = await api.showMenu(items)
  const tabId = tab.id
  if (!choice) return
  if (choice.startsWith('move:')) {
    const target = section === 'pinned' ? 'pinned' : 'today'
    void dispatch({ type: 'tab/move', tabId, target: { section: target, spaceId: choice.slice(5) } })
    return
  }
  switch (choice) {
    case 'pin':
      return void dispatch({ type: 'tab/pin', tabId })
    case 'unpin':
      return void dispatch({ type: 'tab/unpin', tabId })
    case 'favorite':
      return void dispatch({ type: 'tab/favorite', tabId })
    case 'rename':
      return ui.set({ renamingTabId: tabId })
    case 'reset':
      return void dispatch({ type: 'tab/resetPinned', tabId })
    case 'split':
      return void dispatch({ type: 'tab/splitWithActive', tabId })
    case 'separate':
      return void dispatch({ type: 'split/separate', splitId: tab.splitId! })
    case 'duplicate':
      return void dispatch({ type: 'tab/duplicate', tabId })
    case 'copy':
      return void dispatch({ type: 'tab/copyUrl', tabId })
    case 'unload':
      return void dispatch({ type: 'tab/unload', tabId })
    case 'close':
      return void dispatch({ type: 'tab/close', tabId })
    case 'delete':
      return void dispatch({ type: 'tab/delete', tabId })
  }
}

export async function showSplitMenu(splitId: string): Promise<void> {
  const choice = await api.showMenu([{ id: 'separate', label: 'Separate Split View' }])
  if (choice === 'separate') void dispatch({ type: 'split/separate', splitId })
}

export function confirmDeleteSpace(space: Space): boolean {
  return window.confirm(`Delete the space “${space.name}”? Its pinned and Today tabs will be removed.`)
}

export async function showSpaceMenu(space: Space): Promise<void> {
  const state = getState()
  const choice = await api.showMenu([
    { id: 'edit', label: 'Edit Space…' },
    { id: 'clear', label: 'Archive Today Tabs', enabled: space.today.length > 0 },
    separator,
    { id: 'delete', label: 'Delete Space…', enabled: state.spaces.length > 1 }
  ])
  if (choice === 'edit') openDialog({ type: 'edit-space', spaceId: space.id })
  if (choice === 'clear') void dispatch({ type: 'space/clearToday', spaceId: space.id })
  if (choice === 'delete' && confirmDeleteSpace(space)) void dispatch({ type: 'space/delete', spaceId: space.id })
}
