export type KrustyKashSourceId = 'duel_win';

export interface KrustyKashSourceRule {
  enabled: boolean;
  baseAmount: number;
  multiplier: number;
}

export interface KrustyKashConfig {
  globalMultiplier: number;
  eventLabel: string;
  sources: Record<KrustyKashSourceId, KrustyKashSourceRule>;
  updatedAt: string;
}

export interface KrustyKashSourceMeta {
  id: KrustyKashSourceId;
  title: string;
  subtitle: string;
  category: string;
  icon: 'sword';
}

export const KRUSTY_KASH_SOURCES: KrustyKashSourceMeta[] = [
  {
    id: 'duel_win',
    title: 'Win a 1v1 Duel',
    subtitle: 'Awarded once per duel victory (KO, forfeit, or disconnect)',
    category: 'Combat',
    icon: 'sword',
  },
];

export const MULTIPLIER_PRESETS = [1, 1.5, 2, 3, 5] as const;
export const BASE_AMOUNT_PRESETS = [1, 2, 3, 5] as const;

export const DEFAULT_KRUSTY_KASH_CONFIG: KrustyKashConfig = {
  globalMultiplier: 1,
  eventLabel: '',
  sources: {
    duel_win: {
      enabled: true,
      baseAmount: 1,
      multiplier: 1,
    },
  },
  updatedAt: '',
};

export function clampMultiplier(val: unknown): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return 1;
  const clamped = Math.max(0.5, Math.min(10, n));
  return Math.round(clamped * 100) / 100;
}

export function clampBaseAmount(val: unknown): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return 1;
  return Math.max(0, Math.min(100, Math.round(n)));
}

export function normalizeKrustyKashConfig(
  raw?: Partial<KrustyKashConfig> | null
): KrustyKashConfig {
  const r = raw && typeof raw === 'object' ? raw : {};
  const rawSources =
    r.sources && typeof r.sources === 'object'
      ? (r.sources as Partial<Record<KrustyKashSourceId, Partial<KrustyKashSourceRule>>>)
      : {};
  const rawDuel =
    rawSources.duel_win && typeof rawSources.duel_win === 'object'
      ? rawSources.duel_win
      : {};

  return {
    globalMultiplier: clampMultiplier(r.globalMultiplier),
    eventLabel: typeof r.eventLabel === 'string' ? r.eventLabel.trim().slice(0, 32) : '',
    sources: {
      duel_win: {
        enabled: typeof rawDuel.enabled === 'boolean' ? rawDuel.enabled : true,
        baseAmount:
          rawDuel.baseAmount !== undefined ? clampBaseAmount(rawDuel.baseAmount) : 1,
        multiplier:
          rawDuel.multiplier !== undefined ? clampMultiplier(rawDuel.multiplier) : 1,
      },
    },
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : '',
  };
}

export function computeEffectiveKrustyKash(
  config: KrustyKashConfig,
  sourceId: KrustyKashSourceId
): number {
  const rule = config.sources[sourceId];
  if (!rule || !rule.enabled || rule.baseAmount <= 0) return 0;
  return Math.max(
    0,
    Math.min(1000, Math.round(rule.baseAmount * rule.multiplier * config.globalMultiplier))
  );
}

export function computeCombinedMultiplier(
  config: KrustyKashConfig,
  sourceId: KrustyKashSourceId
): number {
  const rule = config.sources[sourceId];
  if (!rule) return 1;
  return Math.round(rule.multiplier * config.globalMultiplier * 100) / 100;
}

export function formatMultiplier(mult: number): string {
  return `${Number(mult.toFixed(2))}×`;
}
