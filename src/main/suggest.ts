import { net } from 'electron'
import { SEARCH_ENGINES } from '../shared/search'
import type { SearchEngineId } from '../shared/types'

const TIMEOUT_MS = 2_000
const cache = new Map<string, string[]>()
let inflight: AbortController | null = null

/** Search-term suggestions from the engine's OpenSearch endpoint. Superseded requests are aborted. */
export async function fetchSuggestions(engineId: SearchEngineId, query: string): Promise<string[]> {
  const engine = SEARCH_ENGINES[engineId]
  const text = query.trim()
  if (!engine?.suggestUrl || !text) return []

  const key = `${engineId}\n${text}`
  const cached = cache.get(key)
  if (cached) return cached

  inflight?.abort()
  const controller = new AbortController()
  inflight = controller
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const response = await net.fetch(engine.suggestUrl.replace('%s', encodeURIComponent(text)), { signal: controller.signal })
    if (!response.ok) return []
    const body: unknown = await response.json()
    const list = Array.isArray(body) && Array.isArray(body[1]) ? body[1].filter((item): item is string => typeof item === 'string') : []
    const suggestions = list.slice(0, 8)
    cache.set(key, suggestions)
    if (cache.size > 200) cache.delete(cache.keys().next().value!)
    return suggestions
  } catch {
    return []
  } finally {
    clearTimeout(timer)
    if (inflight === controller) inflight = null
  }
}
