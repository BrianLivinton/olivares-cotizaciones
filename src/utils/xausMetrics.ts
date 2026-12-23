import type { XausDataStateStatus } from '../types/rates';

export interface ParsedXausSpot {
  spotUsd: number;
  updatedAt: string;
  dataStateStatus: XausDataStateStatus;
  asOf: string | null;
}

export interface ComputedXausMetrics {
  change_24h_abs: number | null;
  change_24h_pct: number | null;
  ytd_return_pct: number | null;
  one_year_return_pct: number | null;
  volatility_30d_pct: number | null;
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value.trim());
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function toPositiveNumber(value: unknown): number | null {
  const n = toFiniteNumber(value);
  return n !== null && n > 0 ? n : null;
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function normalizeDataState(raw: unknown): XausDataStateStatus {
  if (raw === 'fresh' || raw === 'stale' || raw === 'unavailable') return raw;
  return 'fresh';
}

export function parseXausSpot(
  payload: Record<string, unknown>,
  fallbackIso: string
): ParsedXausSpot | null {
  const dataState =
    payload.data_state && typeof payload.data_state === 'object'
      ? (payload.data_state as Record<string, unknown>)
      : null;

  const status = normalizeDataState(
    dataState?.status ?? (payload.stale === true ? 'stale' : 'fresh')
  );

  if (status === 'unavailable') return null;

  const xauObj =
    payload.xau && typeof payload.xau === 'object'
      ? (payload.xau as Record<string, unknown>)
      : null;

  const rawSpot =
    toPositiveNumber(payload.spot_usd_oz) ??
    toPositiveNumber(xauObj?.price) ??
    toPositiveNumber(payload.price);

  if (rawSpot === null || rawSpot < 500 || rawSpot > 25000) {
    return null;
  }

  const asOfRaw =
    (typeof dataState?.as_of === 'string' && dataState.as_of) ||
    (typeof payload.price_as_of === 'string' && payload.price_as_of) ||
    (typeof payload.updated_at === 'string' && payload.updated_at) ||
    null;

  const updatedAt =
    (typeof payload.updated_at === 'string' && payload.updated_at) ||
    asOfRaw ||
    fallbackIso;

  return {
    spotUsd: roundTo(rawSpot, 2),
    updatedAt,
    dataStateStatus: status,
    asOf: asOfRaw,
  };
}

interface IntradayPoint {
  t: number; // unix seconds
  p: number;
}

interface DailyPoint {
  d: string; // YYYY-MM-DD
  c: number;
}

function extractIntradayPoints(payload: unknown): IntradayPoint[] {
  if (!payload || typeof payload !== 'object') return [];
  const obj = payload as Record<string, unknown>;
  if (!Array.isArray(obj.points)) return [];

  const out: IntradayPoint[] = [];
  for (const item of obj.points) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const rawT = toFiniteNumber(rec.t ?? rec.timestamp ?? rec.ts);
    const p = toPositiveNumber(rec.p ?? rec.price ?? rec.close ?? rec.c);
    if (rawT === null || p === null) continue;
    // Handle both unix seconds and unix milliseconds defensively
    const t = rawT > 1e12 ? Math.floor(rawT / 1000) : rawT;
    out.push({ t, p });
  }
  out.sort((a, b) => a.t - b.t);
  return out;
}

function extractDailyPoints(payload: unknown): DailyPoint[] {
  if (!payload || typeof payload !== 'object') return [];
  const obj = payload as Record<string, unknown>;
  if (!Array.isArray(obj.points)) return [];

  const out: DailyPoint[] = [];
  for (const item of obj.points) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const d = typeof rec.d === 'string' ? rec.d : typeof rec.date === 'string' ? rec.date : null;
    const c = toPositiveNumber(rec.c ?? rec.close ?? rec.price);
    if (!d || c === null) continue;
    out.push({ d, c });
  }
  out.sort((a, b) => a.d.localeCompare(b.d));
  return out;
}

function compute24hChange(
  spotUsd: number,
  spotIso: string,
  intradayPayload: unknown,
  dailyPoints: DailyPoint[]
): { abs: number | null; pct: number | null } {
  const spotMs = Date.parse(spotIso);
  const spotSec = Number.isFinite(spotMs) ? Math.floor(spotMs / 1000) : Math.floor(Date.now() / 1000);

  // 1) Primary: closest real intraday reading to 24 hours prior (within [18h, 30h] window)
  const intradayPoints = extractIntradayPoints(intradayPayload);
  if (intradayPoints.length >= 2) {
    const targetSec = spotSec - 86400;
    let bestPoint: IntradayPoint | null = null;
    let bestDiff = Number.POSITIVE_INFINITY;

    for (const pt of intradayPoints) {
      const ageSec = spotSec - pt.t;
      if (ageSec < 18 * 3600 || ageSec > 30 * 3600) continue;
      const diff = Math.abs(pt.t - targetSec);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestPoint = pt;
      }
    }

    if (bestPoint && bestPoint.p > 0) {
      const abs = roundTo(spotUsd - bestPoint.p, 2);
      const pct = roundTo(((spotUsd - bestPoint.p) / bestPoint.p) * 100, 2);
      return { abs, pct };
    }
  }

  // 2) Fallback: last real daily close strictly before the spot's UTC date
  if (dailyPoints.length >= 2) {
    const spotDateStr = Number.isFinite(spotMs)
      ? new Date(spotMs).toISOString().slice(0, 10)
      : new Date().toISOString().slice(0, 10);

    let prevClose: DailyPoint | null = null;
    for (let i = dailyPoints.length - 1; i >= 0; i--) {
      if (dailyPoints[i].d < spotDateStr) {
        prevClose = dailyPoints[i];
        break;
      }
    }
    if (!prevClose) {
      prevClose = dailyPoints[dailyPoints.length - 2];
    }

    if (prevClose && prevClose.c > 0) {
      const abs = roundTo(spotUsd - prevClose.c, 2);
      const pct = roundTo(((spotUsd - prevClose.c) / prevClose.c) * 100, 2);
      return { abs, pct };
    }
  }

  return { abs: null, pct: null };
}

function computeVolatility30d(dailyPoints: DailyPoint[]): number | null {
  if (dailyPoints.length < 31) return null;
  const slice = dailyPoints.slice(-31);
  const logReturns: number[] = [];

  for (let i = 1; i < slice.length; i++) {
    const prev = slice[i - 1].c;
    const curr = slice[i].c;
    if (prev <= 0 || curr <= 0) return null;
    logReturns.push(Math.log(curr / prev));
  }

  const n = logReturns.length;
  if (n < 2) return null;

  const mean = logReturns.reduce((acc, v) => acc + v, 0) / n;
  const sumSq = logReturns.reduce((acc, v) => acc + (v - mean) ** 2, 0);
  const sampleVariance = sumSq / (n - 1);
  const annualizedPct = Math.sqrt(sampleVariance) * Math.sqrt(252) * 100;

  return Number.isFinite(annualizedPct) ? roundTo(annualizedPct, 1) : null;
}

function computeYtdReturn(
  spotUsd: number,
  spotIso: string,
  historyObj: Record<string, unknown> | null,
  dailyPoints: DailyPoint[]
): number | null {
  const precomputed = toFiniteNumber(historyObj?.return_ytd_pct);
  if (precomputed !== null) {
    return roundTo(precomputed, 1);
  }

  if (dailyPoints.length === 0) return null;
  const spotDate = new Date(spotIso);
  const currentYear = Number.isNaN(spotDate.getTime())
    ? new Date().getUTCFullYear()
    : spotDate.getUTCFullYear();
  const prevYearPrefix = `${currentYear - 1}-`;
  const currYearPrefix = `${currentYear}-`;

  // Prefer last close of previous calendar year; fallback to first available close of current year
  let refPoint: DailyPoint | null = null;
  for (let i = dailyPoints.length - 1; i >= 0; i--) {
    if (dailyPoints[i].d.startsWith(prevYearPrefix)) {
      refPoint = dailyPoints[i];
      break;
    }
  }
  if (!refPoint) {
    refPoint = dailyPoints.find((pt) => pt.d.startsWith(currYearPrefix)) ?? null;
  }
  if (!refPoint || refPoint.c <= 0) return null;

  return roundTo(((spotUsd - refPoint.c) / refPoint.c) * 100, 1);
}

function compute1yReturn(
  spotUsd: number,
  spotIso: string,
  historyObj: Record<string, unknown> | null,
  dailyPoints: DailyPoint[]
): number | null {
  const precomputed = toFiniteNumber(historyObj?.return_1y_pct);
  if (precomputed !== null) {
    return roundTo(precomputed, 1);
  }

  if (dailyPoints.length === 0) return null;
  const spotMs = Date.parse(spotIso);
  const baseMs = Number.isFinite(spotMs) ? spotMs : Date.now();
  const targetMs = baseMs - 365 * 86400 * 1000;
  const maxToleranceMs = 15 * 86400 * 1000;

  let bestPoint: DailyPoint | null = null;
  let bestDiff = Number.POSITIVE_INFINITY;

  for (const pt of dailyPoints) {
    const ptMs = Date.parse(`${pt.d}T00:00:00Z`);
    if (!Number.isFinite(ptMs)) continue;
    const diff = Math.abs(ptMs - targetMs);
    if (diff <= maxToleranceMs && diff < bestDiff) {
      bestDiff = diff;
      bestPoint = pt;
    }
  }

  if (!bestPoint || bestPoint.c <= 0) return null;
  return roundTo(((spotUsd - bestPoint.c) / bestPoint.c) * 100, 1);
}

export function computeXausMetrics(
  spotUsd: number,
  spotIso: string,
  intradayPayload: unknown,
  historyPayload: unknown
): ComputedXausMetrics {
  const historyObj =
    historyPayload && typeof historyPayload === 'object'
      ? (historyPayload as Record<string, unknown>)
      : null;

  const dailyPoints = extractDailyPoints(historyPayload);
  const ch24 = compute24hChange(spotUsd, spotIso, intradayPayload, dailyPoints);

  return {
    change_24h_abs: ch24.abs,
    change_24h_pct: ch24.pct,
    ytd_return_pct: computeYtdReturn(spotUsd, spotIso, historyObj, dailyPoints),
    one_year_return_pct: compute1yReturn(spotUsd, spotIso, historyObj, dailyPoints),
    volatility_30d_pct: computeVolatility30d(dailyPoints),
  };
}
