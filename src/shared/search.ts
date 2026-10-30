import type { SearchEngineId } from './types'

export interface SearchEngine {
  id: SearchEngineId
  name: string
  /** `%s` is replaced with the encoded query. */
  searchUrl: string
  /** OpenSearch suggestions endpoint, returning `[query, [suggestion, ...]]`. */
  suggestUrl: string | null
}

export const SEARCH_ENGINES: Record<SearchEngineId, SearchEngine> = {
  google: {
    id: 'google',
    name: 'Google',
    searchUrl: 'https://www.google.com/search?q=%s',
    suggestUrl: 'https://suggestqueries.google.com/complete/search?client=firefox&ie=utf-8&oe=utf-8&q=%s'
  },
  duckduckgo: {
    id: 'duckduckgo',
    name: 'DuckDuckGo',
    searchUrl: 'https://duckduckgo.com/?q=%s',
    suggestUrl: 'https://duckduckgo.com/ac/?type=list&q=%s'
  },
  bing: {
    id: 'bing',
    name: 'Bing',
    searchUrl: 'https://www.bing.com/search?q=%s',
    suggestUrl: 'https://api.bing.com/osjson.aspx?query=%s'
  },
  brave: {
    id: 'brave',
    name: 'Brave Search',
    searchUrl: 'https://search.brave.com/search?q=%s',
    suggestUrl: 'https://search.brave.com/api/suggest?q=%s'
  },
  kagi: {
    id: 'kagi',
    name: 'Kagi',
    searchUrl: 'https://kagi.com/search?q=%s',
    suggestUrl: null
  },
  ecosia: {
    id: 'ecosia',
    name: 'Ecosia',
    searchUrl: 'https://www.ecosia.org/search?q=%s',
    suggestUrl: 'https://ac.ecosia.org/autocomplete?type=list&q=%s'
  }
}

export function searchUrl(engine: SearchEngineId, query: string): string {
  return (SEARCH_ENGINES[engine] ?? SEARCH_ENGINES.google).searchUrl.replace('%s', encodeURIComponent(query))
}
