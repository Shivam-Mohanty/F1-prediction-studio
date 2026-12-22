/**
 * Official Formula 1 Constructor Color Mapping (2018–2026)
 * Covers constructor IDs, short names, and full display names.
 */

const CONSTRUCTOR_COLORS: Record<string, string> = {
  // Red Bull Racing
  red_bull: '#3671C6',
  'red bull': '#3671C6',
  'red bull racing': '#3671C6',
  'oracle red bull racing': '#3671C6',

  // Ferrari
  ferrari: '#E80020',
  'scuderia ferrari': '#E80020',

  // Mercedes
  mercedes: '#27F4D2',
  'mercedes-amg': '#27F4D2',

  // McLaren
  mclaren: '#FF8000',

  // Aston Martin
  aston_martin: '#229971',
  'aston martin': '#229971',

  // Alpine / Renault
  alpine: '#FF87BC',
  'alpine f1 team': '#FF87BC',
  renault: '#FFF500',

  // Williams
  williams: '#64C4FF',

  // RB / Racing Bulls / AlphaTauri / Toro Rosso
  rb: '#6692FF',
  'rb f1 team': '#6692FF',
  racing_bulls: '#6692FF',
  'racing bulls': '#6692FF',
  alphatauri: '#5E8FAA',
  'scuderia alphatauri': '#5E8FAA',
  toro_rosso: '#469BFF',
  'toro rosso': '#469BFF',

  // Haas
  haas: '#B6BABD',
  'haas f1 team': '#B6BABD',

  // Sauber / Kick Sauber / Alfa Romeo / Audi
  sauber: '#52E252',
  kick_sauber: '#52E252',
  'kick sauber': '#52E252',
  'stake f1 team kick sauber': '#52E252',
  alfa: '#C92D4B',
  'alfa romeo': '#C92D4B',
  audi: '#D00000',
  'audi f1 team': '#D00000',

  // Cadillac (2026)
  cadillac: '#C5A059',
  'cadillac f1 team': '#C5A059',

  // Historical 2018–2020
  racing_point: '#F596C8',
  'racing point': '#F596C8',
  force_india: '#F596C8',
  'force india': '#F596C8',
};

const FALLBACK_PALETTE = [
  '#38BDF8',
  '#A78BFA',
  '#FB7185',
  '#34D399',
  '#FBBF24',
  '#F472B6',
];

export function getTeamColor(
  constructorId?: string | null,
  constructorName?: string | null,
  explicitColor?: string | null
): string {
  if (explicitColor && /^#[0-9a-fA-F]{6}$/.test(explicitColor)) {
    return explicitColor;
  }

  const candidates = [constructorId, constructorName]
    .filter((v): v is string => Boolean(v))
    .map((v) => v.trim().toLowerCase());

  for (const key of candidates) {
    if (CONSTRUCTOR_COLORS[key]) {
      return CONSTRUCTOR_COLORS[key];
    }
  }

  // Partial substring match for verbose official team names
  for (const key of candidates) {
    for (const [pattern, hex] of Object.entries(CONSTRUCTOR_COLORS)) {
      if (key.includes(pattern)) {
        return hex;
      }
    }
  }

  // Deterministic fallback hash
  const seed = candidates[0] || 'unknown';
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_PALETTE[hash % FALLBACK_PALETTE.length];
}

export interface CompoundStyle {
  label: string;
  short: string;
  color: string;
  textColor: string;
}

export const COMPOUND_STYLES: Record<string, CompoundStyle> = {
  SOFT: { label: 'Soft', short: 'S', color: '#EF4444', textColor: '#FFFFFF' },
  MEDIUM: { label: 'Medium', short: 'M', color: '#FACC15', textColor: '#0B0E14' },
  HARD: { label: 'Hard', short: 'H', color: '#F8FAFC', textColor: '#0B0E14' },
  INTERMEDIATE: { label: 'Inter', short: 'I', color: '#22C55E', textColor: '#0B0E14' },
  WET: { label: 'Wet', short: 'W', color: '#3B82F6', textColor: '#FFFFFF' },
  UNKNOWN: { label: 'Unknown', short: '?', color: '#64748B', textColor: '#FFFFFF' },
};

export function getCompoundStyle(compound?: string | null): CompoundStyle {
  if (!compound) return COMPOUND_STYLES.UNKNOWN;
  const key = compound.trim().toUpperCase();
  return COMPOUND_STYLES[key] ?? COMPOUND_STYLES.UNKNOWN;
}

export function formatPct(value: number, decimals = 1): string {
  return `${(value * 100).toFixed(decimals)}%`;
}

export function formatLapTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '—';
  const mins = Math.floor(seconds / 60);
  const secs = seconds - mins * 60;
  const secsStr = secs < 10 ? `0${secs.toFixed(3)}` : secs.toFixed(3);
  return `${mins}:${secsStr}`;
}
