import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { SEARCH_ENGINES } from '../../../shared/search'
import { SPACE_COLORS, type AppState, type SearchEngineId, type Settings, type SpaceColor } from '../../../shared/types'
import { displayHost } from '../../../shared/url'
import { confirmDeleteSpace } from '../lib/menus'
import { api, dispatch, useAppState } from '../lib/state'
import { SPACE_ICONS, SPACE_THEMES, themeVars } from '../lib/theme'
import { ui, type Dialog } from '../lib/ui'
import { cls, matchesQuery, timeAgo } from '../lib/util'
import { IconButton, SiteIcon } from './common'

export function DialogHost({ dialog }: { dialog: Dialog }) {
  const close = () => ui.set({ dialog: null })
  switch (dialog.type) {
    case 'new-space':
      return <SpaceDialog onClose={close} />
    case 'edit-space':
      return <SpaceDialog spaceId={dialog.spaceId} onClose={close} />
    case 'settings':
      return <SettingsDialog onClose={close} />
    case 'archive':
      return <ArchiveDialog onClose={close} />
  }
}

function Modal({ title, width = 420, onClose, children }: { title: string; width?: number; onClose: () => void; children: ReactNode }) {
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    api.focusUI()
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && close.current()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return (
    <div className="modal-layer" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="modal" style={{ width }} role="dialog" aria-label={title}>
        <div className="modal-header">
          <h2>{title}</h2>
          <IconButton label="Close" onClick={onClose}>
            <X size={16} />
          </IconButton>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  )
}

/** Picks a color no other space uses yet. */
function unusedColor(state: AppState): SpaceColor {
  return SPACE_COLORS.find((color) => !state.spaces.some((space) => space.color === color)) ?? 'blue'
}

function SpaceDialog({ spaceId, onClose }: { spaceId?: string; onClose: () => void }) {
  const state = useAppState()
  const existing = spaceId ? state.spaces.find((space) => space.id === spaceId) : undefined
  const [name, setName] = useState(existing?.name ?? '')
  const [icon, setIcon] = useState(existing?.icon ?? '💼')
  const [color, setColor] = useState<SpaceColor>(existing?.color ?? unusedColor(state))
  const [isolated, setIsolated] = useState(false)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (existing) void dispatch({ type: 'space/update', spaceId: existing.id, name, icon, color })
    else void dispatch({ type: 'space/create', name: name.trim() || 'Untitled', icon, color, isolated })
    onClose()
  }

  return (
    <Modal title={existing ? 'Edit Space' : 'New Space'} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <div className="space-preview" style={themeVars(color) as CSSProperties}>
          <span className="space-preview-icon">{icon}</span>
          <span>{name.trim() || 'Untitled'}</span>
        </div>
        <label className="field">
          <span className="field-label">Name</span>
          <input autoFocus value={name} placeholder="Work, Personal, Side Project…" onChange={(event) => setName(event.target.value)} />
        </label>
        <div className="field">
          <span className="field-label">Icon</span>
          <div className="icon-grid">
            {SPACE_ICONS.map((choice) => (
              <button
                type="button"
                key={choice}
                className={cls('icon-choice', choice === icon && 'selected')}
                onClick={() => setIcon(choice)}
              >
                {choice}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <span className="field-label">Color</span>
          <div className="color-row">
            {SPACE_COLORS.map((choice) => (
              <button
                type="button"
                key={choice}
                title={SPACE_THEMES[choice].label}
                aria-label={SPACE_THEMES[choice].label}
                className={cls('color-choice', choice === color && 'selected')}
                style={themeVars(choice) as CSSProperties}
                onClick={() => setColor(choice)}
              />
            ))}
          </div>
        </div>
        {!existing && (
          <label className="check">
            <input type="checkbox" checked={isolated} onChange={(event) => setIsolated(event.target.checked)} />
            <span>
              <strong>Separate profile</strong>
              <span className="check-detail">Keep this space’s cookies, logins and site data apart from your other spaces.</span>
            </span>
          </label>
        )}
        <div className="form-actions">
          {existing && state.spaces.length > 1 && (
            <button
              type="button"
              className="button danger"
              onClick={() => {
                if (!confirmDeleteSpace(existing)) return
                void dispatch({ type: 'space/delete', spaceId: existing.id })
                onClose()
              }}
            >
              Delete Space
            </button>
          )}
          <span className="spacer" />
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button primary">
            {existing ? 'Save' : 'Create Space'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

const ARCHIVE_OPTIONS: Array<[number, string]> = [
  [12, '12 hours'],
  [24, '24 hours'],
  [168, '7 days'],
  [720, '30 days'],
  [0, 'Never']
]

function SettingsDialog({ onClose }: { onClose: () => void }) {
  const { settings } = useAppState()
  const update = (patch: Partial<Settings>) => void dispatch({ type: 'settings/update', patch })
  return (
    <Modal title="Settings" width={480} onClose={onClose}>
      <div className="settings">
        <div className="setting">
          <div className="setting-text">
            <div className="setting-label">Search engine</div>
          </div>
          <select value={settings.searchEngine} onChange={(event) => update({ searchEngine: event.target.value as SearchEngineId })}>
            {Object.values(SEARCH_ENGINES).map((engine) => (
              <option key={engine.id} value={engine.id}>
                {engine.name}
              </option>
            ))}
          </select>
        </div>
        <div className="setting">
          <div className="setting-text">
            <div className="setting-label">Search suggestions</div>
            <div className="setting-detail">Sends what you type in the command bar to your search engine.</div>
          </div>
          <input
            type="checkbox"
            className="switch"
            checked={settings.searchSuggestions}
            onChange={(event) => update({ searchSuggestions: event.target.checked })}
          />
        </div>
        <div className="setting">
          <div className="setting-text">
            <div className="setting-label">Archive Today tabs after</div>
            <div className="setting-detail">Unpinned tabs you haven’t looked at for this long move to the archive.</div>
          </div>
          <select value={settings.archiveAfterHours} onChange={(event) => update({ archiveAfterHours: Number(event.target.value) })}>
            {ARCHIVE_OPTIONS.map(([hours, label]) => (
              <option key={hours} value={hours}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="setting">
          <div className="setting-text">
            <div className="setting-label">Appearance</div>
          </div>
          <div className="segmented">
            {(['system', 'light', 'dark'] as const).map((theme) => (
              <button
                type="button"
                key={theme}
                className={cls(settings.theme === theme && 'selected')}
                onClick={() => update({ theme })}
              >
                {theme[0].toUpperCase() + theme.slice(1)}
              </button>
            ))}
          </div>
        </div>
        <div className="setting">
          <div className="setting-text">
            <div className="setting-label">Browsing history</div>
            <div className="setting-detail">Used for suggestions in the command bar.</div>
          </div>
          <button
            type="button"
            className="button"
            onClick={() => window.confirm('Clear all browsing history?') && void dispatch({ type: 'history/clear' })}
          >
            Clear History
          </button>
        </div>
      </div>
    </Modal>
  )
}

function ArchiveDialog({ onClose }: { onClose: () => void }) {
  const state = useAppState()
  const [filter, setFilter] = useState('')
  const entries = state.archive.filter((entry) => matchesQuery(filter, entry.title, entry.url))
  const spaceName = (id: string) => state.spaces.find((space) => space.id === id)?.name
  return (
    <Modal title="Archived Tabs" width={540} onClose={onClose}>
      <input
        className="search-field"
        autoFocus
        placeholder="Search archived tabs"
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
      />
      <div className="archive-list">
        {entries.length === 0 && (
          <div className="archive-empty">
            {state.archive.length ? 'No archived tabs match.' : 'Tabs you close, and Today tabs that expire, are kept here.'}
          </div>
        )}
        {entries.map((entry) => (
          <div
            key={entry.id}
            className="archive-item"
            onClick={() => {
              void dispatch({ type: 'archive/restore', id: entry.id })
              onClose()
            }}
          >
            <SiteIcon src={entry.favicon} url={entry.url} />
            <div className="archive-text">
              <div className="archive-title">{entry.title || displayHost(entry.url)}</div>
              <div className="archive-meta">
                {[displayHost(entry.url), spaceName(entry.spaceId), timeAgo(entry.archivedAt)].filter(Boolean).join(' · ')}
              </div>
            </div>
          </div>
        ))}
      </div>
      {state.archive.length > 0 && (
        <div className="form-actions">
          <span className="spacer" />
          <button type="button" className="button" onClick={() => void dispatch({ type: 'archive/clear' })}>
            Clear Archive
          </button>
        </div>
      )}
    </Modal>
  )
}
