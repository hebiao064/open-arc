import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IPC, type OpenArcAPI } from '../shared/api'
import type { AppState, UICommand } from '../shared/types'

function listen<T>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, payload: T) => listener(payload)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

const api: OpenArcAPI = {
  platform: process.platform,
  getState: () => ipcRenderer.invoke(IPC.getState),
  onState: (listener) => listen<AppState>(IPC.state, listener),
  onCommand: (listener) => listen<UICommand>(IPC.command, listener),
  dispatch: (action) => ipcRenderer.invoke(IPC.dispatch, action),
  setViewport: (viewport) => ipcRenderer.send(IPC.viewport, viewport),
  capture: () => ipcRenderer.invoke(IPC.capture),
  searchHistory: (query, limit) => ipcRenderer.invoke(IPC.searchHistory, query, limit),
  suggest: (query) => ipcRenderer.invoke(IPC.suggest, query),
  showMenu: (items) => ipcRenderer.invoke(IPC.menu, items),
  find: (text, options) => ipcRenderer.send(IPC.find, text, options),
  stopFind: () => ipcRenderer.send(IPC.stopFind),
  focusActiveTab: () => ipcRenderer.send(IPC.focusActiveTab),
  focusUI: () => ipcRenderer.send(IPC.focusUI)
}

contextBridge.exposeInMainWorld('openArc', api)
