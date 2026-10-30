import fs from 'node:fs'
import path from 'node:path'
import { app, shell, type DownloadItem, type Session } from 'electron'
import type { DownloadState } from '../shared/types'
import { newId, type Store } from './store'

const MAX_LISTED = 30
const items = new Map<string, DownloadItem>()

function uniquePath(dir: string, filename: string): string {
  const base = path.basename(filename) || 'download'
  const ext = path.extname(base)
  const stem = base.slice(0, base.length - ext.length)
  let candidate = path.join(dir, base)
  for (let n = 1; fs.existsSync(candidate); n++) candidate = path.join(dir, `${stem} (${n})${ext}`)
  return candidate
}

/** Saves downloads straight to the Downloads folder and tracks their progress for the sidebar. */
export function installDownloads(session: Session, store: Store, notify: (message: string) => void): void {
  session.on('will-download', (_event, item) => {
    const target = uniquePath(app.getPath('downloads'), item.getFilename())
    item.setSavePath(target)

    const download: DownloadState = {
      id: newId(),
      filename: path.basename(target),
      path: target,
      url: item.getURL(),
      receivedBytes: 0,
      totalBytes: item.getTotalBytes(),
      state: 'progressing',
      startedAt: Date.now()
    }
    items.set(download.id, item)
    store.downloads.unshift(download)
    store.downloads.splice(MAX_LISTED)
    store.commit(false)

    item.on('updated', (_e, state) => {
      download.receivedBytes = item.getReceivedBytes()
      download.totalBytes = item.getTotalBytes()
      download.state = state === 'interrupted' ? 'interrupted' : 'progressing'
      store.commit(false)
    })
    item.once('done', (_e, state) => {
      download.receivedBytes = item.getReceivedBytes()
      download.state = state
      items.delete(download.id)
      store.commit(false)
      if (state === 'completed') {
        app.dock?.downloadFinished(target)
        notify(`Downloaded ${download.filename}`)
      }
    })
  })
}

export function openDownload(store: Store, id: string): void {
  const download = store.downloads.find((d) => d.id === id)
  if (download?.state === 'completed') void shell.openPath(download.path)
}

export function revealDownload(store: Store, id: string): void {
  const download = store.downloads.find((d) => d.id === id)
  if (download) shell.showItemInFolder(download.path)
}

export function cancelDownload(id: string): void {
  items.get(id)?.cancel()
}

export function clearDownloads(store: Store): void {
  store.downloads = store.downloads.filter((d) => d.state === 'progressing')
  store.commit(false)
}
