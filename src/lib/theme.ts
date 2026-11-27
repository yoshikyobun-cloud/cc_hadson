import { Hct, MaterialDynamicColors, SchemeExpressive, argbFromHex, hexFromArgb } from '@material/material-color-utilities';

const ROLES = [
  'primary', 'onPrimary', 'primaryContainer', 'onPrimaryContainer', 'primaryFixed', 'primaryFixedDim', 'onPrimaryFixed',
  'secondary', 'onSecondary', 'secondaryContainer', 'onSecondaryContainer',
  'tertiary', 'onTertiary', 'tertiaryContainer', 'onTertiaryContainer',
  'error', 'onError', 'errorContainer', 'onErrorContainer',
  'surface', 'onSurface', 'surfaceVariant', 'onSurfaceVariant', 'surfaceDim', 'surfaceBright',
  'surfaceContainerLowest', 'surfaceContainerLow', 'surfaceContainer', 'surfaceContainerHigh', 'surfaceContainerHighest',
  'inverseSurface', 'inverseOnSurface', 'inversePrimary', 'outline', 'outlineVariant', 'shadow', 'scrim', 'background', 'onBackground',
] as const;

function kebab(s: string) {
  return s.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
}

function cssFor(seed: string, dark: boolean): string {
  const scheme = new SchemeExpressive(Hct.fromInt(argbFromHex(seed)), dark, 0, '2025', 'phone');
  const lines: string[] = [];
  for (const r of ROLES) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const dc = (MaterialDynamicColors as any)[r];
    if (!dc) continue;
    lines.push(`--md-sys-color-${kebab(r)}: ${hexFromArgb(dc.getArgb(scheme))};`);
  }
  return lines.join('\n');
}

export type ThemeMode = 'system' | 'light' | 'dark';
export const SEEDS = ['#6750A4', '#B3261E', '#E8730C', '#386A20', '#00677F', '#8E4585'];

/** M3 Expressive（2025 カラースペック）のダイナミックカラーを CSS 変数として適用 */
export function applyTheme(seed: string, mode: ThemeMode) {
  let el = document.getElementById('m3-theme') as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement('style');
    el.id = 'm3-theme';
    document.head.appendChild(el);
  }
  const light = cssFor(seed, false);
  const dark = cssFor(seed, true);
  el.textContent =
    mode === 'system'
      ? `:root{${light}}\n@media (prefers-color-scheme: dark){:root{${dark}}}`
      : `:root{${mode === 'dark' ? dark : light}}`;
  document.documentElement.dataset.theme = mode;
  const meta = document.querySelector('meta[name="theme-color"]');
  meta?.setAttribute('content', seed);
}
