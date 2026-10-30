import fs from 'node:fs'
import path from 'node:path'
import type { HistoryEntry } from '../shared/types'

const MAX_ENTRIES = 10_000
const SAVE_DELAY_MS = 2_000
const DAY_MS = 86_400_000

interface IndexedEntry extends HistoryEntry {
  host: string
}

function hostOf(url: string): string {
  return /^[a-z]+:\/\/([^/?#]+)/i.exec(url)?.[1].toLowerCase().replace(/^www\./, '') ?? ''
}

function recordable(url: string): boolean {
  return /^(https?|file):/i.test(url)
}

/** Visited pages, used for command bar suggestions. */
export class History {
  private readonly file: string
  private readonly entries = new Map<string, IndexedEntry>()
  private saveTimer: ReturnType<typeof setTimeout> | null = null

  constructor(dir: string) {
    this.file = path.join(dir, 'history.json')
    try {
      const saved = JSON.parse(fs.readFileSync(this.file, 'utf8')) as HistoryEntry[]
      for (const entry of saved) {
        if (entry && typeof entry.url === 'string') this.entries.set(entry.url, { ...entry, host: hostOf(entry.url) })
      }
    } catch {
      // No history yet.
    }
  }

  add(url: string, title: string): void {
    if (!recordable(url)) return
    const existing = this.entries.get(url)
    if (existing) {
      existing.visitCount += 1
      existing.lastVisitAt = Date.now()
      if (title) existing.title = title
    } else {
      this.entries.set(url, { url, title, visitCount: 1, lastVisitAt: Date.now(), host: hostOf(url) })
      if (this.entries.size > MAX_ENTRIES) this.prune()
    }
    this.scheduleSave()
  }

  setTitle(url: string, title: string): void {
    const entry = this.entries.get(url)
    if (entry && title && entry.title !== title) {
      entry.title = title
      this.scheduleSave()
    }
  }

  search(query: string, limit = 6): HistoryEntry[] {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
    if (terms.length === 0) return []
    const now = Date.now()
    const scored: Array<{ entry: IndexedEntry; score: number }> = []
    for (const entry of this.entries.values()) {
      const url = entry.url.toLowerCase()
      const title = entry.title.toLowerCase()
      let score = 0
      let matched = true
      for (const term of terms) {
        if (entry.host.startsWith(term)) score += 8
        else if (title.startsWith(term) || title.includes(` ${term}`)) score += 3
        else if (url.includes(term) || title.includes(term)) score += 1
        else {
          matched = false
          break
        }
      }
      if (!matched) continue
      const ageDays = (now - entry.lastVisitAt) / DAY_MS
      score += Math.log2(1 + entry.visitCount) * 1.5 + Math.max(0, 3 - ageDays / 7) - url.length / 200
      scored.push({ entry, score })
    }
    scored.sort((a, b) => b.score - a.score)
    return scored.slice(0, limit).map(({ entry: { url, title, visitCount, lastVisitAt } }) => ({ url, title, visitCount, lastVisitAt }))
  }

  clear(): void {
    this.entries.clear()
    this.scheduleSave()
  }

  flush(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer)
    this.saveTimer = null
    try {
      const list: HistoryEntry[] = [...this.entries.values()].map(({ url, title, visitCount, lastVisitAt }) => ({ url, title, visitCount, lastVisitAt }))
      const tmp = `${this.file}.tmp`
      fs.writeFileSync(tmp, JSON.stringify(list))
      fs.renameSync(tmp, this.file)
    } catch (error) {
      console.error('[history] could not save', error)
    }
  }

  private prune(): void {
    const oldest = [...this.entries.values()].sort((a, b) => a.lastVisitAt - b.lastVisitAt)
    for (const entry of oldest.slice(0, this.entries.size - MAX_ENTRIES + 500)) this.entries.delete(entry.url)
  }

  private scheduleSave(): void {
    if (!this.saveTimer) this.saveTimer = setTimeout(() => this.flush(), SAVE_DELAY_MS)
  }
}
