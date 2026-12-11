export const ICON_SVG: Record<string, string> = {
  DRIVE: '<path d="M12 21V5M6 11l6-6 6 6"/>',
  WIDE: '<path d="M3 12h17M14 6l6 6-6 6"/>',
  LONG: '<path d="M3 20C5 6 17 6 19 17M14 15l5 3 2-6"/>',
  SPLIT: '<path d="M12 22v-8M12 14L5 6M12 14l7-8M5 11V6h5M14 6h5v5"/>',
  FINISH: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5"/>',
  HOLD: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
  PRESS: '<path d="M4 4l6 6M20 4l-6 6M12 21v-9"/><circle cx="12" cy="12" r="2.5"/>',
  COVER: '<path d="M3 8h18M3 16h18M7 4v16M17 4v16"/>',
  DROP: '<path d="M6 4l6 6 6-6M6 12l6 6 6-6"/>',
};

export function icon(read: string, size = 28): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_SVG[read]}</svg>`;
}
