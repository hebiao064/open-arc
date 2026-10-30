import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react'
import { PANE_GAP, paneRects, visiblePanes, type PaneSet } from '../../../shared/layout'
import type { PaneCapture, Rect, Space } from '../../../shared/types'
import { api, dispatch, useAppState } from '../lib/state'
import { onFindStep, openCommandBar, ui, useUI } from '../lib/ui'
import { activeSpace, cls, shortcut } from '../lib/util'
import { CommandBar } from './CommandBar'
import { DialogHost } from './Dialogs'
import { IconButton } from './common'

/**
 * The area right of the sidebar. Web pages are native views the main process draws on top of it,
 * so this component reports where they go and draws the frames behind them. While an overlay is
 * open the views are removed and screenshots stand in for them.
 */
export function ContentArea() {
  const state = useAppState()
  const space = activeSpace(state)
  const panes = visiblePanes(space.activeTabId, state.tabs, state.splits)
  const commandBar = useUI((store) => store.commandBar)
  const dialog = useUI((store) => store.dialog)
  const peek = useUI((store) => store.peek)
  const findOpen = useUI((store) => store.findOpen)
  const covered = !!commandBar || !!dialog || peek
  const trafficLights = !state.ui.sidebarCollapsed || peek

  const area = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [shots, setShots] = useState<PaneCapture[] | null>(null)
  const [hidden, setHidden] = useState(false)

  useLayoutEffect(() => {
    const element = area.current
    if (!element) return
    const report = () => {
      const rect = element.getBoundingClientRect()
      setSize({ width: rect.width, height: rect.height })
      api.setViewport({
        insets: {
          top: rect.top,
          left: rect.left,
          right: window.innerWidth - rect.right,
          bottom: window.innerHeight - rect.bottom
        },
        hidden,
        trafficLights
      })
    }
    report()
    const observer = new ResizeObserver(report)
    observer.observe(element)
    window.addEventListener('resize', report)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', report)
    }
  }, [hidden, trafficLights])

  useEffect(() => {
    let cancelled = false
    if (covered) {
      void api.capture().then((captured) => {
        if (cancelled) return
        setShots(captured)
        // Let the screenshots paint before the live pages are pulled.
        requestAnimationFrame(() => requestAnimationFrame(() => !cancelled && setHidden(true)))
      })
      return () => {
        cancelled = true
      }
    }
    setHidden(false)
    const timer = window.setTimeout(() => setShots(null), 200)
    return () => window.clearTimeout(timer)
  }, [covered])

  const rects = paneRects({ x: 0, y: 0, width: size.width, height: size.height }, panes.sizes)
  const split = panes.tabIds.length > 1
  return (
    <main className={cls('content', (commandBar || dialog) && 'dimmed')}>
      {findOpen && space.activeTabId && <FindBar tabId={space.activeTabId} />}
      <div className="pane-area" ref={area}>
        {rects.map((rect, i) => {
          const tabId = panes.tabIds[i]
          const shot = shots?.find((s) => s.tabId === tabId)
          return (
            <div
              key={tabId}
              className={cls('pane', split && tabId === space.activeTabId && 'focused')}
              style={{ left: rect.x, top: rect.y, width: rect.width, height: rect.height }}
            >
              {shot && <img className="pane-shot" src={shot.dataUrl} alt="" draggable={false} />}
            </div>
          )
        })}
        {split && rects.slice(0, -1).map((rect, i) => <SplitDivider key={i} index={i} rect={rect} panes={panes} width={size.width} />)}
        {panes.tabIds.length === 0 && <EmptyState space={space} />}
        {commandBar && <CommandBar key={commandBar.id} mode={commandBar.mode} />}
        {dialog && <DialogHost dialog={dialog} />}
      </div>
    </main>
  )
}

function SplitDivider({ index, rect, panes, width }: { index: number; rect: Rect; panes: PaneSet; width: number }) {
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    const handle = event.currentTarget
    handle.setPointerCapture(event.pointerId)
    const startX = event.clientX
    const sizes = [...panes.sizes]
    const total = sizes.reduce((sum, s) => sum + s, 0)
    const pair = sizes[index] + sizes[index + 1]
    const available = Math.max(1, width - PANE_GAP * (sizes.length - 1))
    let frame = 0
    const move = (e: PointerEvent) => {
      const left = Math.min(pair - 0.1 * total, Math.max(0.1 * total, sizes[index] + ((e.clientX - startX) / available) * total))
      const next = [...sizes]
      next[index] = left
      next[index + 1] = pair - left
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => void dispatch({ type: 'split/resize', splitId: panes.splitId!, sizes: next }))
    }
    const up = () => {
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', up)
    }
    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', up)
  }
  return <div className="split-divider" style={{ left: rect.x + rect.width, width: PANE_GAP }} onPointerDown={onPointerDown} />
}

function EmptyState({ space }: { space: Space }) {
  return (
    <div className="empty-state">
      <div className="empty-icon">{space.icon}</div>
      <div className="empty-title">{space.name}</div>
      <button type="button" className="empty-search" onClick={() => openCommandBar('new')}>
        <Search size={15} />
        <span>Search or enter address</span>
        <kbd>{shortcut('Mod+T')}</kbd>
      </button>
    </div>
  )
}

function FindBar({ tabId }: { tabId: string }) {
  const find = useAppState().find
  const focus = useUI((store) => store.findFocus)
  const [text, setText] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const openedFor = useRef(tabId)

  const close = () => {
    ui.set({ findOpen: false })
    api.stopFind()
  }
  const step = (forward: boolean) => {
    if (text) api.find(text, { forward, newSearch: false })
  }

  useEffect(() => {
    api.focusUI()
    input.current?.focus()
    input.current?.select()
  }, [focus])
  useEffect(() => onFindStep(step))
  // Searching belongs to one page; switching tabs ends it.
  useEffect(() => {
    if (tabId !== openedFor.current) close()
  }, [tabId])

  const result = find && find.tabId === tabId && text ? find : null
  return (
    <div className="find-bar">
      <Search size={14} className="find-icon" />
      <input
        ref={input}
        value={text}
        placeholder="Find in page"
        spellCheck={false}
        onChange={(event) => {
          setText(event.target.value)
          api.find(event.target.value, { forward: true, newSearch: true })
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            step(!event.shiftKey)
          } else if (event.key === 'Escape') {
            event.preventDefault()
            close()
          }
        }}
      />
      <span className="find-count">{result ? (result.matches ? `${result.activeMatch} of ${result.matches}` : 'No matches') : ''}</span>
      <IconButton label="Previous Match" onClick={() => step(false)}>
        <ChevronUp size={15} />
      </IconButton>
      <IconButton label="Next Match" onClick={() => step(true)}>
        <ChevronDown size={15} />
      </IconButton>
      <IconButton label="Done" onClick={close}>
        <X size={15} />
      </IconButton>
    </div>
  )
}
