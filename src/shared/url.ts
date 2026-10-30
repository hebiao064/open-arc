import { searchUrl } from './search'
import type { SearchEngineId } from './types'

const SCHEME = /^([a-z][a-z0-9+.-]*):/i
const KNOWN_SCHEMES = new Set(['http', 'https', 'file', 'about', 'data', 'view-source', 'chrome', 'mailto', 'tel', 'ftp'])
const HOST_WITH_PORT = /^(localhost|[a-z0-9-]+(\.[a-z0-9-]+)*|\[[0-9a-f:]+\]):\d{1,5}([/?#].*)?$/i
const LOCALHOST = /^localhost([/?#].*)?$/i
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}([/?#].*)?$/
const DOMAIN = /^((?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+([a-z][a-z0-9-]*[a-z0-9]))([/?#].*)?$/i
// File names people often search for that would otherwise parse as domains ("node.js", "readme.md").
const FILE_EXTENSIONS = new Set(['js', 'ts', 'jsx', 'tsx', 'json', 'md', 'py', 'txt', 'yml', 'yaml', 'lock', 'log', 'html', 'css', 'png', 'jpg', 'gif', 'svg', 'pdf'])

export interface ResolvedInput {
  url: string
  isSearch: boolean
}

/** Turns what someone typed into a URL to load: a web address when it looks like one, otherwise a search. */
export function resolveInput(input: string, engine: SearchEngineId): ResolvedInput | null {
  const text = input.trim()
  if (!text) return null
  const search = { url: searchUrl(engine, text), isSearch: true }
  if (/\s/.test(text)) return search

  if (HOST_WITH_PORT.test(text) || LOCALHOST.test(text) || IPV4.test(text)) {
    return { url: `http://${text}`, isSearch: false }
  }

  const scheme = SCHEME.exec(text)?.[1].toLowerCase()
  if (scheme) {
    if (scheme === 'javascript') return search
    if (KNOWN_SCHEMES.has(scheme) || text.slice(scheme.length + 1).startsWith('//')) {
      return isValidUrl(text) ? { url: text, isSearch: false } : search
    }
  }

  const domain = DOMAIN.exec(text)
  if (domain) {
    const [, host, tld, rest] = domain
    const looksLikeFile = !rest && !host.toLowerCase().startsWith('www.') && FILE_EXTENSIONS.has(tld.toLowerCase())
    if (!looksLikeFile) return { url: `https://${text}`, isSearch: false }
  }
  return search
}

export function isValidUrl(text: string): boolean {
  try {
    new URL(text)
    return true
  } catch {
    return false
  }
}

export function isWebUrl(url: string): boolean {
  return /^https?:\/\//i.test(url)
}

/** Short form of a URL for the sidebar: the host without "www.", or a file name. */
export function displayHost(url: string): string {
  if (!url || url === 'about:blank') return 'New Tab'
  try {
    const parsed = new URL(url)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed.hostname.replace(/^www\./, '')
    if (parsed.protocol === 'file:') return decodeURIComponent(parsed.pathname.split('/').pop() || parsed.pathname)
    return url
  } catch {
    return url
  }
}

/** True when both URLs point at the same page, ignoring the fragment and a trailing slash. */
export function samePage(a: string, b: string): boolean {
  const normalize = (url: string) => url.replace(/#.*$/, '').replace(/\/$/, '')
  return normalize(a) === normalize(b)
}
