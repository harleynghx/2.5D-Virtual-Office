export type RouletteColor = 'green' | 'red' | 'black';

export type RouletteBetType =
  | 'red'
  | 'black'
  | 'even'
  | 'odd'
  | 'low'
  | 'high'
  | 'dozen_1'
  | 'dozen_2'
  | 'dozen_3'
  | 'green'
  | 'number';

export interface RouletteSpinRequest {
  bet: number;
  betType: RouletteBetType;
  betNumber?: number | null;
}

export interface RouletteSpinResult {
  pocket: number;
  color: RouletteColor;
  won: boolean;
  multiplier: number;
  bet: number;
  payout: number;
  net: number;
  balance: number;
}

export const ROULETTE_MIN_BET = 1;
export const ROULETTE_MAX_BET = 1000;

/** Standard European single-zero wheel order (clockwise starting at 0). */
export const ROULETTE_WHEEL_ORDER: readonly number[] = [
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24,
  16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26,
];

export const ROULETTE_RED_NUMBERS: ReadonlySet<number> = new Set([
  1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36,
]);

export function getRoulettePocketColor(pocket: number): RouletteColor {
  if (pocket === 0) return 'green';
  return ROULETTE_RED_NUMBERS.has(pocket) ? 'red' : 'black';
}

export function getRouletteBetMultiplier(betType: RouletteBetType): number {
  switch (betType) {
    case 'red':
    case 'black':
    case 'even':
    case 'odd':
    case 'low':
    case 'high':
      return 2;
    case 'dozen_1':
    case 'dozen_2':
    case 'dozen_3':
      return 3;
    case 'green':
    case 'number':
      return 36;
  }
}

export function evaluateRouletteBet(
  betType: RouletteBetType,
  betNumber: number | null | undefined,
  pocket: number
): { won: boolean; multiplier: number; color: RouletteColor } {
  const color = getRoulettePocketColor(pocket);
  let won = false;

  switch (betType) {
    case 'red':
      won = color === 'red';
      break;
    case 'black':
      won = color === 'black';
      break;
    case 'even':
      won = pocket > 0 && pocket % 2 === 0;
      break;
    case 'odd':
      won = pocket > 0 && pocket % 2 === 1;
      break;
    case 'low':
      won = pocket >= 1 && pocket <= 18;
      break;
    case 'high':
      won = pocket >= 19 && pocket <= 36;
      break;
    case 'dozen_1':
      won = pocket >= 1 && pocket <= 12;
      break;
    case 'dozen_2':
      won = pocket >= 13 && pocket <= 24;
      break;
    case 'dozen_3':
      won = pocket >= 25 && pocket <= 36;
      break;
    case 'green':
      won = pocket === 0;
      break;
    case 'number':
      won =
        typeof betNumber === 'number' &&
        Number.isInteger(betNumber) &&
        betNumber >= 0 &&
        betNumber <= 36 &&
        pocket === betNumber;
      break;
  }

  return {
    won,
    multiplier: won ? getRouletteBetMultiplier(betType) : 0,
    color,
  };
}

export function formatRouletteBetLabel(
  betType: RouletteBetType,
  betNumber?: number | null
): string {
  switch (betType) {
    case 'red':
      return 'RED';
    case 'black':
      return 'BLACK';
    case 'even':
      return 'EVEN';
    case 'odd':
      return 'ODD';
    case 'low':
      return '1–18';
    case 'high':
      return '19–36';
    case 'dozen_1':
      return '1st 12';
    case 'dozen_2':
      return '2nd 12';
    case 'dozen_3':
      return '3rd 12';
    case 'green':
      return '0 GREEN';
    case 'number':
      return `#${betNumber ?? 0}`;
  }
}
