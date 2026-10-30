import { useSyncExternalStore } from 'react'
import type { Action, AppState } from '../../../shared/types'

export const api = window.openArc

let current: AppState | null = null
const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

/** Subscribes to state from the main process and resolves once the first snapshot is in. */
export async function loadState(): Promise<void> {
  api.onState((next) => {
    current = next
    emit()
  })
  const initial = await api.getState()
  if (!current) {
    current = initial
    emit()
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useAppState(): AppState {
  return useSyncExternalStore(subscribe, () => current!)
}

export function getState(): AppState {
  return current!
}

export function dispatch(action: Action): Promise<void> {
  return api.dispatch(action)
}
