import type { SpaceColor } from '../../../shared/types'

export const SPACE_THEMES: Record<SpaceColor, { hue: number; sat: number; label: string }> = {
  blue: { hue: 216, sat: 82, label: 'Blue' },
  purple: { hue: 262, sat: 68, label: 'Purple' },
  pink: { hue: 328, sat: 72, label: 'Pink' },
  red: { hue: 2, sat: 70, label: 'Red' },
  orange: { hue: 26, sat: 86, label: 'Orange' },
  yellow: { hue: 46, sat: 86, label: 'Yellow' },
  green: { hue: 146, sat: 44, label: 'Green' },
  teal: { hue: 182, sat: 54, label: 'Teal' },
  gray: { hue: 222, sat: 8, label: 'Gray' }
}

export const SPACE_ICONS = [
  '🏠', '💼', '🎨', '📚', '🎮', '🎵', '✈️', '🛒',
  '💡', '🧪', '🌱', '⚡️', '🔥', '🌙', '⭐️', '🍿',
  '🏃', '💰', '🧠', '📷', '✦', '◆', '●', '▲'
]

export function themeVars(color: SpaceColor): Record<string, number> {
  const theme = SPACE_THEMES[color]
  return { '--hue': theme.hue, '--sat': theme.sat }
}
