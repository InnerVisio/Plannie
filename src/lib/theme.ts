export type Rgb = [number, number, number];

const LIGHT_SURFACE = '#FFFFFF';
const DARK_SURFACE = '#151C25';
const DARK_FG = '#0B0F14';

export const isValidHex = (v: string) => /^#[0-9a-fA-F]{6}$/.test(v);

export function hexToRgb(hex: string): Rgb {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export function rgbToHex([r, g, b]: Rgb): string {
  const c = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`.toUpperCase();
}

export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Mixes `amount` (0..1) of `colour` into `base`. */
export function mix(base: string, colour: string, amount: number): string {
  const a = hexToRgb(base);
  const b = hexToRgb(colour);
  return rgbToHex([0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * amount) as Rgb);
}

const darken = (hex: string, amount: number) => mix(hex, '#000000', amount);
const lighten = (hex: string, amount: number) => mix(hex, '#FFFFFF', amount);

export function getClientThemeVars(hex: string, mode: 'light' | 'dark'): Record<string, string> {
  const surface = mode === 'light' ? LIGHT_SURFACE : DARK_SURFACE;
  let accent = hex.toUpperCase();
  for (let i = 0; i < 60 && contrast(accent, surface) < 3; i++) {
    accent = mode === 'light' ? darken(accent, 0.05) : lighten(accent, 0.05);
  }
  const fg = contrast(accent, '#FFFFFF') >= contrast(accent, DARK_FG) ? '#FFFFFF' : DARK_FG;
  return {
    '--accent': accent,
    '--accent-hover': mode === 'light' ? darken(accent, 0.08) : lighten(accent, 0.08),
    '--accent-fg': fg,
    '--accent-soft': mix(surface, accent, 0.14),
    '--client-tint': hex,
  };
}
