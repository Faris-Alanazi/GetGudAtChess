export interface BoardTheme {
  id: string;
  name: string;
  light: string;
  dark: string;
  /** highlight for the last move */
  last: string;
  /** colour of the legal-move dots */
  dot: string;
}

export const BOARD_THEMES: BoardTheme[] = [
  { id: 'slate', name: 'Slate', light: '#c9d1dc', dark: '#6b7a90', last: 'rgba(250, 204, 21, 0.38)', dot: 'rgba(14, 16, 20, 0.35)' },
  { id: 'wood', name: 'Wood', light: '#f0d9b5', dark: '#b58863', last: 'rgba(155, 199, 0, 0.42)', dot: 'rgba(20, 85, 30, 0.45)' },
  { id: 'green', name: 'Green', light: '#eeeed2', dark: '#769656', last: 'rgba(246, 246, 105, 0.6)', dot: 'rgba(0, 0, 0, 0.18)' },
  { id: 'ocean', name: 'Ocean', light: '#dee3e6', dark: '#8ca2ad', last: 'rgba(96, 165, 250, 0.42)', dot: 'rgba(14, 40, 70, 0.3)' },
  { id: 'sand', name: 'Sand', light: '#ece2cf', dark: '#c3a57d', last: 'rgba(234, 179, 8, 0.38)', dot: 'rgba(60, 40, 20, 0.3)' },
  { id: 'night', name: 'Night', light: '#5b6474', dark: '#363d4a', last: 'rgba(74, 222, 128, 0.32)', dot: 'rgba(232, 234, 240, 0.28)' },
  { id: 'lavender', name: 'Lavender', light: '#e6e1f2', dark: '#9a8cc2', last: 'rgba(250, 204, 21, 0.4)', dot: 'rgba(40, 20, 80, 0.3)' },
  { id: 'coral', name: 'Coral', light: '#f3e4dc', dark: '#c98d7a', last: 'rgba(96, 165, 250, 0.38)', dot: 'rgba(70, 25, 15, 0.3)' },
];

export const PIECE_SETS: { id: string; name: string }[] = [
  { id: 'classic', name: 'Classic' },
  { id: 'symbols', name: 'Symbols' },
];

export function themeById(id: string): BoardTheme {
  return BOARD_THEMES.find((t) => t.id === id) ?? BOARD_THEMES[0];
}

/** CSS variables for a board element. */
export function themeVars(t: BoardTheme): Record<string, string> {
  return {
    '--sq-light': t.light,
    '--sq-dark': t.dark,
    '--sq-last': t.last,
    '--sq-selected': 'rgba(74, 222, 128, 0.45)',
    '--sq-dot': t.dot,
  };
}
