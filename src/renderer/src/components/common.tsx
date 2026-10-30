import { useState, type ButtonHTMLAttributes } from 'react'
import type { TabState } from '../../../shared/types'
import { displayHost } from '../../../shared/url'
import { cls, tabUrl } from '../lib/util'

export function IconButton({
  label,
  className,
  children,
  ...props
}: { label: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className={cls('icon-button', className)} title={label} aria-label={label} {...props}>
      {children}
    </button>
  )
}

/** A site's favicon, or its first letter when there is none. */
export function SiteIcon({
  src,
  url,
  size = 16,
  loading = false
}: {
  src: string | null
  url: string
  size?: number
  loading?: boolean
}) {
  const [failed, setFailed] = useState<string | null>(null)
  const image = src && src !== failed ? src : null
  const letter = (displayHost(url).replace(/^New Tab$/, '')[0] ?? '').toUpperCase() || '•'
  return (
    <span className={cls('favicon', loading && 'loading')} style={{ width: size, height: size }}>
      {image ? (
        <img src={image} alt="" draggable={false} onError={() => setFailed(image)} />
      ) : (
        <span className="favicon-letter" style={{ fontSize: Math.round(size * 0.62) }}>
          {letter}
        </span>
      )}
    </span>
  )
}

export function Favicon({ tab, size }: { tab: TabState; size?: number }) {
  return <SiteIcon src={tab.favicon} url={tabUrl(tab)} size={size} loading={tab.loading} />
}
