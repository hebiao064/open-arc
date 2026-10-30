const PREFIX = 'data:text/html;charset=utf-8,'
const MARKER = /^<!--openarc-error (.*?)-->/

export interface LoadError {
  url: string
  code: number
  description: string
}

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

function headline(code: number): string {
  if (code === -105 || code === -137) return 'Can’t find this site'
  if (code === -106) return 'You’re offline'
  if (code === -102) return 'This site refused to connect'
  if (code === -118 || code === -7) return 'This site took too long to respond'
  if (code <= -200 && code > -300) return 'This connection isn’t private'
  return 'This page couldn’t load'
}

/**
 * A page for failed loads. The failure is embedded in a comment so a tab that returns to this
 * entry through back/forward can still show and retry the original URL.
 */
export function errorPageUrl(error: LoadError, searchUrl: string | null): string {
  let host = error.url
  try {
    host = new URL(error.url).host || error.url
  } catch {
    // Show the raw URL.
  }
  const retry = /^(https?|file):/i.test(error.url)
    ? `<a class="button" href="${escape(error.url)}">Try Again</a>`
    : ''
  const search = searchUrl ? `<a class="link" href="${escape(searchUrl)}">Search for “${escape(host)}” instead</a>` : ''
  const html = `<!--openarc-error ${encodeURIComponent(JSON.stringify(error))}--><!doctype html>
<html><head><meta charset="utf-8"><title>${escape(host)}</title>
<style>
  :root { color-scheme: light dark; --fg: #1d1d1f; --dim: #6e6e73; --bg: #ffffff; --accent: #2f6fed; }
  @media (prefers-color-scheme: dark) { :root { --fg: #f5f5f7; --dim: #98989d; --bg: #1c1c1e; --accent: #6a9bff; } }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: var(--bg); color: var(--fg);
    font: 15px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif; }
  main { max-width: 440px; padding: 32px; text-align: center; }
  .glyph { color: var(--dim); margin-bottom: 12px; }
  h1 { font-size: 22px; font-weight: 600; margin: 0 0 8px; }
  p { color: var(--dim); margin: 0 0 4px; word-break: break-word; }
  code { font-size: 12px; color: var(--dim); }
  .actions { margin-top: 24px; display: flex; flex-direction: column; gap: 12px; align-items: center; }
  .button { background: var(--accent); color: white; text-decoration: none; padding: 8px 18px; border-radius: 8px; font-weight: 500; }
  .link { color: var(--accent); text-decoration: none; }
</style></head>
<body><main>
  <svg class="glyph" width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
  <h1>${headline(error.code)}</h1>
  <p>${escape(host)}</p>
  <code>${escape(error.description || `Error ${error.code}`)}</code>
  <div class="actions">${retry}${search}</div>
</main></body></html>`
  return PREFIX + encodeURIComponent(html)
}

/** Recovers the failure from an error page URL, or null for any other URL. */
export function parseErrorPage(url: string): LoadError | null {
  if (!url.startsWith(PREFIX)) return null
  try {
    const match = MARKER.exec(decodeURIComponent(url.slice(PREFIX.length)))
    return match ? (JSON.parse(decodeURIComponent(match[1])) as LoadError) : null
  } catch {
    return null
  }
}
