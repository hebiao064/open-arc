import { useEffect, useRef, type CSSProperties } from 'react'
import { ContentArea } from './components/ContentArea'
import { Sidebar } from './components/Sidebar'
import { api, useAppState } from './lib/state'
import { SPACE_THEMES } from './lib/theme'
import { openCommandBar, openDialog, openFind, stepFind, toast, ui, useUI } from './lib/ui'
import { activeSpace, cls } from './lib/util'

/** Keeps hue changes on the short way around the color wheel, so the gradient doesn't sweep through every color. */
function useNearestHue(target: number): number {
  const previous = useRef(target)
  let hue = target
  while (hue - previous.current > 180) hue -= 360
  while (previous.current - hue > 180) hue += 360
  previous.current = hue
  return hue
}

function useMainCommands() {
  useEffect(
    () =>
      api.onCommand((command) => {
        switch (command.type) {
          case 'command-bar':
            openCommandBar(command.mode)
            break
          case 'find':
            if (command.action === 'open') openFind()
            else stepFind(command.action === 'next')
            break
          case 'dialog':
            openDialog({ type: command.dialog })
            break
          case 'toast':
            toast(command.message)
            break
        }
      }),
    []
  )
}

/** A strip along the left edge that shows the collapsed sidebar on hover. */
function PeekEdge() {
  const timer = useRef<number | undefined>(undefined)
  return (
    <div
      className="peek-edge"
      onMouseEnter={() => (timer.current = window.setTimeout(() => ui.set({ peek: true }), 60))}
      onMouseLeave={() => window.clearTimeout(timer.current)}
    />
  )
}

export function App() {
  const state = useAppState()
  const space = activeSpace(state)
  const peek = useUI((store) => store.peek)
  const dragWidth = useUI((store) => store.sidebarDragWidth)
  const theme = SPACE_THEMES[space.color]
  const hue = useNearestHue(theme.hue)
  const collapsed = state.ui.sidebarCollapsed
  useMainCommands()

  useEffect(() => {
    if (!collapsed) ui.set({ peek: false })
  }, [collapsed])

  const style = {
    '--hue': hue,
    '--sat': theme.sat,
    '--sidebar-width': `${dragWidth ?? state.ui.sidebarWidth}px`
  } as CSSProperties

  return (
    <div className={cls('app', `platform-${state.platform}`, collapsed && 'sidebar-collapsed')} style={style}>
      {!collapsed && <Sidebar />}
      {collapsed && peek && <Sidebar floating />}
      {collapsed && !peek && <PeekEdge />}
      <ContentArea />
    </div>
  )
}
