import type { OpenArcAPI } from '../../shared/api'

declare global {
  interface Window {
    openArc: OpenArcAPI
  }
}

export {}
