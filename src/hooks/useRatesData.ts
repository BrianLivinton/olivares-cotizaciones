import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_CONFIG,
  FALLBACK_COTIZACIONES,
  type AppConfig,
  type BlockAuditEntry,
  type CotizacionesData,
  type EmergencyOverrides,
  type InternationalGoldQuote,
  type LiveFeedStatus,
  type XausDataStateStatus,
} from '../types/rates';
import { BA_TIMEZONE, formatBuenosAiresTime } from '../utils/formatters';
import { computeXausMetrics, parseXausSpot } from '../utils/xausMetrics';

const OVERRIDES_STORAGE_KEY = 'og_olivares_emergency_overrides_v4';

interface LiveDolarBluePayload {
  compra: number;
  venta: number;
  updatedAt: string;
}

interface LiveXausPayload {
  spotUsd: number;
  updatedAt: string;
  dataStateStatus: XausDataStateStatus;
  asOf: string | null;
  change_24h_abs: number | null;
  change_24h_pct: number | null;
  ytd_return_pct: number | null;
  one_year_return_pct: number | null;
  volatility_30d_pct: number | null;
  hasAnyMomentum: boolean;
}

interface LiveOlivaresPayload {
  currency?: 'ARS' | 'USD';
  updatedAt: string;
  oro24k: { compra: number | null; venta: number | null };
  oro18k: { compra: number | null; venta: number | null };
  oro14k: { compra: number | null; venta: number | null };
}

function loadStoredOverrides(): EmergencyOverrides | null {
  try {
    const raw = window.localStorage.getItem(OVERRIDES_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as EmergencyOverrides;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveStoredOverrides(overrides: EmergencyOverrides | null): void {
  try {
    const hasAnyEnabled =
      overrides &&
      (overrides.dolarBlue?.enabled ||
        overrides.bancoCiudadOro?.enabled ||
        overrides.olivaresGroup?.enabled);

    if (!hasAnyEnabled) {
      window.localStorage.removeItem(OVERRIDES_STORAGE_KEY);
    } else {
      window.localStorage.setItem(OVERRIDES_STORAGE_KEY, JSON.stringify(overrides));
    }
  } catch {
    // Ignore restricted kiosk storage errors
  }
}

function parsePositiveNum(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
  if (typeof value === 'string') {
    const cleaned = value.trim().replace(/[$\s]/g, '');
    if (!cleaned) return null;
    const n = Number(cleaned);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
}

function parseOlivaresJsonPayload(
  payload: unknown,
  fallbackIso: string
): LiveOlivaresPayload | null {
  if (!payload || typeof payload !== 'object') return null;
  const root = payload as Record<string, unknown>;
  const container =
    root.metales && typeof root.metales === 'object'
      ? (root.metales as Record<string, unknown>)
      : root.olivaresGroup &&
          typeof root.olivaresGroup === 'object' &&
          (root.olivaresGroup as Record<string, unknown>).metales &&
          typeof (root.olivaresGroup as Record<string, unknown>).metales === 'object'
        ? ((root.olivaresGroup as Record<string, unknown>).metales as Record<string, unknown>)
        : root;

  const extractPair = (keys: string[]) => {
    for (const k of keys) {
      const node = container[k];
      if (node && typeof node === 'object') {
        const rec = node as Record<string, unknown>;
        const compra = parsePositiveNum(rec.compra ?? rec.buy);
        const venta = parsePositiveNum(rec.venta ?? rec.sell);
        if (compra !== null || venta !== null) {
          return { compra, venta };
        }
      }
    }
    return { compra: null, venta: null };
  };

  const oro24k = extractPair(['oro24k', '24K', '24k', 'oro_24k']);
  const oro18k = extractPair(['oro18k', '18K', '18k', 'oro_18k']);
  const oro14k = extractPair(['oro14k', '14K', '14k', 'oro_14k']);

  const hasAny =
    oro24k.compra !== null ||
    oro24k.venta !== null ||
    oro18k.compra !== null ||
    oro18k.venta !== null ||
    oro14k.compra !== null ||
    oro14k.venta !== null;

  if (!hasAny) return null;

  const rawCurrency = root.currency;
  const currency = rawCurrency === 'ARS' || rawCurrency === 'USD' ? rawCurrency : undefined;
  const updatedAt =
    typeof root.updatedAt === 'string' && root.updatedAt
      ? root.updatedAt
      : typeof root.updated_at === 'string' && root.updated_at
        ? root.updated_at
        : fallbackIso;

  return { currency, updatedAt, oro24k, oro18k, oro14k };
}

async function fetchWithTimeout(url: string, timeoutMs = 10000): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      cache: 'no-store',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
  } finally {
    window.clearTimeout(timer);
  }
}

function formatShortTime(iso: string | null | undefined, tz: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return formatBuenosAiresTime(d, tz, false);
}

export function useRatesData() {
  const [jsonRates, setJsonRates] = useState<CotizacionesData>(FALLBACK_COTIZACIONES);
  const [liveBlue, setLiveBlue] = useState<LiveDolarBluePayload | null>(null);
  const [liveXaus, setLiveXaus] = useState<LiveXausPayload | null>(null);
  const [liveOlivares, setLiveOlivares] = useState<LiveOlivaresPayload | null>(null);
  const [config, setConfig] = useState<AppConfig>(DEFAULT_CONFIG);
  const [overrides, setOverrides] = useState<EmergencyOverrides | null>(() => loadStoredOverrides());

  const [liveStatus, setLiveStatus] = useState<LiveFeedStatus>(() => {
    const nowIso = new Date().toISOString();
    return {
      dolarBlue: {
        label: 'Dólar Blue en vivo (dolarapi.com)',
        ok: false,
        state: 'fallback',
        lastSuccessAt: null,
        lastCheckedAt: nowIso,
        detail: 'Iniciando consulta en vivo...',
      },
      oroInternacional: {
        label: 'Oro Internacional en vivo (XAUS · xaus.com)',
        ok: false,
        state: 'fallback',
        lastSuccessAt: null,
        lastCheckedAt: nowIso,
        detail: 'Iniciando consulta XAUS (spot, intraday, history)...',
      },
      olivaresGroup: {
        label: 'Olivares Group (olivares_json_url / archivo)',
        ok: true,
        state: 'fallback',
        lastSuccessAt: null,
        lastCheckedAt: nowIso,
        detail: 'Leyendo desde ./cotizaciones.json (actualizado por GitHub Actions).',
      },
      cotizacionesJson: {
        label: 'Archivo estático ./cotizaciones.json',
        ok: false,
        state: 'fallback',
        lastSuccessAt: null,
        lastCheckedAt: nowIso,
        detail: 'Iniciando lectura local...',
      },
    };
  });

  const [progress, setProgress] = useState<number>(0);
  const cycleStartRef = useRef<number>(Date.now());
  const isFetchingRef = useRef<boolean>(false);
  const intervalMs = Math.max(30, config.display.refreshIntervalSeconds || 180) * 1000;

  const fetchAll = useCallback(async () => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;

    try {
      const checkedAt = new Date().toISOString();
      const cacheBuster = `t=${Date.now()}`;
      let resolvedConfig = DEFAULT_CONFIG;

      try {
        const cfgResp = await fetchWithTimeout(`./config.json?${cacheBuster}`, 8000);
        if (cfgResp.ok) {
          const cfgJson = (await cfgResp.json()) as Partial<AppConfig>;
          resolvedConfig = {
            olivares_page_url:
              typeof cfgJson.olivares_page_url === 'string' && cfgJson.olivares_page_url.trim()
                ? cfgJson.olivares_page_url.trim()
                : DEFAULT_CONFIG.olivares_page_url,
            olivares_json_url:
              typeof cfgJson.olivares_json_url === 'string'
                ? cfgJson.olivares_json_url.trim()
                : DEFAULT_CONFIG.olivares_json_url,
            display: {
              ...DEFAULT_CONFIG.display,
              ...(cfgJson.display || {}),
            },
            liveApis: {
              ...DEFAULT_CONFIG.liveApis,
              ...(cfgJson.liveApis || {}),
            },
          };
          setConfig(resolvedConfig);
        }
      } catch {
        // Keep default config silently
      }

      const dolarUrl = resolvedConfig.liveApis.dolarBlueUrl || DEFAULT_CONFIG.liveApis.dolarBlueUrl;
      const xausSpotUrl =
        resolvedConfig.liveApis.xausSpotUrl || DEFAULT_CONFIG.liveApis.xausSpotUrl;
      const xausIntradayUrl =
        resolvedConfig.liveApis.xausIntradayUrl || DEFAULT_CONFIG.liveApis.xausIntradayUrl;
      const xausHistoryUrl =
        resolvedConfig.liveApis.xausHistoryUrl || DEFAULT_CONFIG.liveApis.xausHistoryUrl;
      const olivaresJsonUrl = resolvedConfig.olivares_json_url;

      const [jsonResult, blueResult, spotResult, intradayResult, historyResult, olivaresResult] =
        await Promise.allSettled([
          fetchWithTimeout(`./cotizaciones.json?${cacheBuster}`, 8000).then(async (r) => {
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            return (await r.json()) as CotizacionesData;
          }),
          fetchWithTimeout(dolarUrl, 10000).then(async (r) => {
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            return (await r.json()) as Record<string, unknown>;
          }),
          fetchWithTimeout(xausSpotUrl, 10000).then(async (r) => {
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            return (await r.json()) as Record<string, unknown>;
          }),
          fetchWithTimeout(xausIntradayUrl, 10000).then(async (r) => {
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            return (await r.json()) as Record<string, unknown>;
          }),
          fetchWithTimeout(xausHistoryUrl, 10000).then(async (r) => {
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            return (await r.json()) as Record<string, unknown>;
          }),
          olivaresJsonUrl
            ? fetchWithTimeout(olivaresJsonUrl, 10000).then(async (r) => {
                if (!r.ok) throw new Error(`HTTP ${r.status}`);
                return (await r.json()) as Record<string, unknown>;
              })
            : Promise.resolve(null),
        ]);

      // 1) ./cotizaciones.json
      if (jsonResult.status === 'fulfilled') {
        const parsed = jsonResult.value;
        if (
          parsed?.dolarBlue &&
          parsed?.oroInternacional &&
          typeof parsed.oroInternacional.spotUsd === 'number' &&
          parsed?.bancoCiudadOro?.oroCompraPorGramo &&
          typeof parsed.bancoCiudadOro.oroCompraPorGramo['24K'] === 'number' &&
          typeof parsed.bancoCiudadOro.oroCompraPorGramo['18K'] === 'number' &&
          typeof parsed.bancoCiudadOro.oroCompraPorGramo['14K'] === 'number' &&
          parsed?.bancoCiudadOro?.lingotesVenta &&
          typeof parsed.bancoCiudadOro.lingotesVenta['1g'] === 'number' &&
          typeof parsed.bancoCiudadOro.lingotesVenta['10g'] === 'number' &&
          typeof parsed.bancoCiudadOro.lingotesVenta['50g'] === 'number' &&
          parsed?.olivaresGroup?.metales?.oro14k
        ) {
          setJsonRates(parsed);
          setLiveStatus((prev) => ({
            ...prev,
            cotizacionesJson: {
              ...prev.cotizacionesJson,
              ok: true,
              state: 'ok',
              lastSuccessAt: checkedAt,
              lastCheckedAt: checkedAt,
              detail: 'Lectura correcta de ./cotizaciones.json.',
            },
          }));
        } else {
          setLiveStatus((prev) => ({
            ...prev,
            cotizacionesJson: {
              ...prev.cotizacionesJson,
              ok: false,
              state: 'fallback',
              lastCheckedAt: checkedAt,
              detail: 'Estructura incompleta en ./cotizaciones.json; usando referencia inicial.',
            },
          }));
        }
      } else {
        const reason =
          jsonResult.reason instanceof Error ? jsonResult.reason.message : 'Error de red';
        setLiveStatus((prev) => ({
          ...prev,
          cotizacionesJson: {
            ...prev.cotizacionesJson,
            ok: false,
            state: 'fallback',
            lastCheckedAt: checkedAt,
            detail: `Sin lectura de ./cotizaciones.json (${reason}).`,
          },
        }));
      }

      // 2) Live Dólar Blue
      if (blueResult.status === 'fulfilled') {
        const payload = blueResult.value;
        const compra = parsePositiveNum(payload.compra);
        const venta = parsePositiveNum(payload.venta);
        const updatedAt =
          typeof payload.fechaActualizacion === 'string' && payload.fechaActualizacion
            ? payload.fechaActualizacion
            : checkedAt;

        if (compra !== null && venta !== null) {
          setLiveBlue({ compra, venta, updatedAt });
          setLiveStatus((prev) => ({
            ...prev,
            dolarBlue: {
              ...prev.dolarBlue,
              ok: true,
              state: 'live_api',
              lastSuccessAt: checkedAt,
              lastCheckedAt: checkedAt,
              detail: `En vivo desde dolarapi.com. Compra $${compra} · Venta $${venta}.`,
            },
          }));
        } else {
          setLiveStatus((prev) => ({
            ...prev,
            dolarBlue: {
              ...prev.dolarBlue,
              ok: false,
              state: 'fallback',
              lastCheckedAt: checkedAt,
              detail: 'Respuesta sin valores numéricos válidos.',
            },
          }));
        }
      } else {
        const reason =
          blueResult.reason instanceof Error ? blueResult.reason.message : 'CORS o red';
        setLiveStatus((prev) => ({
          ...prev,
          dolarBlue: {
            ...prev.dolarBlue,
            ok: false,
            state: 'fallback',
            lastCheckedAt: checkedAt,
            detail: `Sin respuesta directa (${reason}). Usando último dato válido o referencia.`,
          },
        }));
      }

      // 3) Live XAUS Gold Data API (spot + intraday + history)
      if (spotResult.status === 'fulfilled') {
        const parsedSpot = parseXausSpot(spotResult.value, checkedAt);

        if (parsedSpot) {
          const intradayPayload =
            intradayResult.status === 'fulfilled' ? intradayResult.value : null;
          const historyPayload =
            historyResult.status === 'fulfilled' ? historyResult.value : null;

          const metrics = computeXausMetrics(
            parsedSpot.spotUsd,
            parsedSpot.asOf || parsedSpot.updatedAt,
            intradayPayload,
            historyPayload
          );

          const hasAnyMomentum =
            metrics.change_24h_pct !== null ||
            metrics.ytd_return_pct !== null ||
            metrics.one_year_return_pct !== null ||
            metrics.volatility_30d_pct !== null;

          setLiveXaus({
            spotUsd: parsedSpot.spotUsd,
            updatedAt: parsedSpot.updatedAt,
            dataStateStatus: parsedSpot.dataStateStatus,
            asOf: parsedSpot.asOf,
            ...metrics,
            hasAnyMomentum,
          });

          const stateTag = parsedSpot.dataStateStatus === 'stale' ? 'diferido' : 'fresh';
          const metricParts: string[] = [];
          if (metrics.change_24h_pct !== null) metricParts.push(`24h ${metrics.change_24h_pct}%`);
          if (metrics.ytd_return_pct !== null) metricParts.push(`YTD ${metrics.ytd_return_pct}%`);
          if (metrics.volatility_30d_pct !== null)
            metricParts.push(`Vol30d ${metrics.volatility_30d_pct}%`);

          setLiveStatus((prev) => ({
            ...prev,
            oroInternacional: {
              ...prev.oroInternacional,
              ok: true,
              state: 'live_api',
              lastSuccessAt: checkedAt,
              lastCheckedAt: checkedAt,
              detail: `XAUS en vivo (${stateTag}): USD ${parsedSpot.spotUsd.toFixed(2)}${
                metricParts.length ? ` · ${metricParts.join(' · ')}` : ''
              }.`,
            },
          }));
        } else {
          setLiveStatus((prev) => ({
            ...prev,
            oroInternacional: {
              ...prev.oroInternacional,
              ok: false,
              state: 'fallback',
              lastCheckedAt: checkedAt,
              detail: 'XAUS reportó unavailable o precio fuera de rango; usando archivo/respaldo.',
            },
          }));
        }
      } else {
        const reason =
          spotResult.reason instanceof Error ? spotResult.reason.message : 'CORS o red';
        setLiveStatus((prev) => ({
          ...prev,
          oroInternacional: {
            ...prev.oroInternacional,
            ok: false,
            state: 'fallback',
            lastCheckedAt: checkedAt,
            detail: `Sin respuesta directa de xaus.com (${reason}). Mostrando archivo/respaldo.`,
          },
        }));
      }

      // 4) Optional direct Olivares JSON URL (if configured in config.json)
      if (!olivaresJsonUrl) {
        setLiveOlivares(null);
        setLiveStatus((prev) => ({
          ...prev,
          olivaresGroup: {
            ...prev.olivaresGroup,
            ok: true,
            state: 'ok',
            lastCheckedAt: checkedAt,
            detail: `Actualizado vía GitHub Actions desde ${resolvedConfig.olivares_page_url}.`,
          },
        }));
      } else if (olivaresResult.status === 'fulfilled' && olivaresResult.value) {
        const parsedOg = parseOlivaresJsonPayload(olivaresResult.value, checkedAt);
        if (parsedOg) {
          setLiveOlivares(parsedOg);
          setLiveStatus((prev) => ({
            ...prev,
            olivaresGroup: {
              ...prev.olivaresGroup,
              ok: true,
              state: 'live_api',
              lastSuccessAt: checkedAt,
              lastCheckedAt: checkedAt,
              detail: `En vivo desde ${olivaresJsonUrl}.`,
            },
          }));
        } else {
          setLiveStatus((prev) => ({
            ...prev,
            olivaresGroup: {
              ...prev.olivaresGroup,
              ok: false,
              state: 'fallback',
              lastCheckedAt: checkedAt,
              detail: 'olivares_json_url no devolvió kilates válidos; usando ./cotizaciones.json.',
            },
          }));
        }
      } else {
        const reason =
          olivaresResult.status === 'rejected' && olivaresResult.reason instanceof Error
            ? olivaresResult.reason.message
            : 'CORS o red';
        setLiveStatus((prev) => ({
          ...prev,
          olivaresGroup: {
            ...prev.olivaresGroup,
            ok: false,
            state: 'fallback',
            lastCheckedAt: checkedAt,
            detail: `Sin respuesta de olivares_json_url (${reason}); usando ./cotizaciones.json.`,
          },
        }));
      }

      cycleStartRef.current = Date.now();
      setProgress(0);
    } finally {
      isFetchingRef.current = false;
    }
  }, []);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  useEffect(() => {
    const refreshTimer = window.setInterval(() => {
      void fetchAll();
    }, intervalMs);

    const progressTimer = window.setInterval(() => {
      const elapsed = Date.now() - cycleStartRef.current;
      setProgress(Math.min(1, Math.max(0, elapsed / intervalMs)));
    }, 200);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        const elapsed = Date.now() - cycleStartRef.current;
        if (elapsed > 10000) {
          void fetchAll();
        }
      }
    };

    const handleOnline = () => {
      void fetchAll();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);

    return () => {
      window.clearInterval(refreshTimer);
      window.clearInterval(progressTimer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
    };
  }, [fetchAll, intervalMs]);

  const applyOverrides = useCallback((next: EmergencyOverrides) => {
    const payload: EmergencyOverrides = {
      ...next,
      updatedAt: new Date().toISOString(),
    };
    saveStoredOverrides(payload);
    setOverrides(payload);
  }, []);

  const clearOverrides = useCallback(() => {
    saveStoredOverrides(null);
    setOverrides(null);
  }, []);

  const effectiveRates = useMemo<CotizacionesData>(() => {
    const tz = config.display.timezone || BA_TIMEZONE;

    // 1. Dólar Blue
    let dolarBlue = jsonRates.dolarBlue;
    if (liveBlue) {
      dolarBlue = {
        ...jsonRates.dolarBlue,
        compra: liveBlue.compra,
        venta: liveBlue.venta,
        updatedAt: liveBlue.updatedAt,
        status: 'live_api',
      };
    }
    if (overrides?.dolarBlue?.enabled) {
      dolarBlue = {
        ...dolarBlue,
        compra: overrides.dolarBlue.compra,
        venta: overrides.dolarBlue.venta,
        updatedAt: overrides.updatedAt,
        status: 'manual',
      };
    }

    // 2. Oro Internacional (XAUS Gold Data API: spot + intraday + history)
    let oroInternacional: InternationalGoldQuote = { ...jsonRates.oroInternacional };
    if (liveXaus) {
      const isStale = liveXaus.dataStateStatus === 'stale';
      const refIso = liveXaus.asOf || liveXaus.updatedAt;
      const hm = formatShortTime(refIso, tz);

      oroInternacional = {
        ...jsonRates.oroInternacional,
        spotUsd: liveXaus.spotUsd,
        spotSource: 'live_api',
        spotSourceLabel: isStale ? 'XAUS · Diferido' : 'XAUS · En vivo',
        updated_at: liveXaus.updatedAt,
        dataStateStatus: liveXaus.dataStateStatus,
        asOf: liveXaus.asOf,
        change_24h_abs: liveXaus.change_24h_abs,
        change_24h_pct: liveXaus.change_24h_pct,
        ytd_return_pct: liveXaus.ytd_return_pct,
        one_year_return_pct: liveXaus.one_year_return_pct,
        volatility_30d_pct: liveXaus.volatility_30d_pct,
        marketMomentumSource: 'live',
        marketMomentumLabel: !liveXaus.hasAnyMomentum
          ? 'XAUS · Sin métricas'
          : isStale
            ? hm
              ? `XAUS · Diferido ${hm}`
              : 'XAUS · Diferido'
            : hm
              ? `XAUS · En vivo ${hm}`
              : 'XAUS · En vivo',
        marketMomentumUpdatedAt: refIso,
        status: 'live_api',
      };
    }

    // 3. Banco Ciudad · Oro (24K/18K/14K compra + 1 g, 10 g, 50 g lingotes venta)
    let bancoCiudadOro = jsonRates.bancoCiudadOro;
    if (overrides?.bancoCiudadOro?.enabled) {
      bancoCiudadOro = {
        ...jsonRates.bancoCiudadOro,
        oroCompraPorGramo: {
          '24K':
            overrides.bancoCiudadOro.oroCompraPorGramo?.['24K'] ??
            jsonRates.bancoCiudadOro.oroCompraPorGramo['24K'],
          '18K':
            overrides.bancoCiudadOro.oroCompraPorGramo?.['18K'] ??
            jsonRates.bancoCiudadOro.oroCompraPorGramo['18K'],
          '14K':
            overrides.bancoCiudadOro.oroCompraPorGramo?.['14K'] ??
            jsonRates.bancoCiudadOro.oroCompraPorGramo['14K'],
        },
        lingotesVenta: {
          '1g':
            overrides.bancoCiudadOro.lingotesVenta?.['1g'] ??
            jsonRates.bancoCiudadOro.lingotesVenta['1g'],
          '10g':
            overrides.bancoCiudadOro.lingotesVenta?.['10g'] ??
            jsonRates.bancoCiudadOro.lingotesVenta['10g'],
          '50g':
            overrides.bancoCiudadOro.lingotesVenta?.['50g'] ??
            jsonRates.bancoCiudadOro.lingotesVenta['50g'],
        },
        updatedAt: overrides.updatedAt,
        status: 'manual',
      };
    }

    // 4. Olivares Group (Priority: local override > live olivares_json_url > cotizaciones.json)
    let olivaresGroup = jsonRates.olivaresGroup;
    if (liveOlivares) {
      olivaresGroup = {
        ...jsonRates.olivaresGroup,
        currency: liveOlivares.currency || jsonRates.olivaresGroup.currency,
        configured: true,
        source_status: 'En vivo · Web',
        updatedAt: liveOlivares.updatedAt,
        status: 'live_api',
        metales: {
          oro24k: {
            ...jsonRates.olivaresGroup.metales.oro24k,
            compra: liveOlivares.oro24k.compra ?? jsonRates.olivaresGroup.metales.oro24k.compra,
            venta: liveOlivares.oro24k.venta ?? jsonRates.olivaresGroup.metales.oro24k.venta,
          },
          oro18k: {
            ...jsonRates.olivaresGroup.metales.oro18k,
            compra: liveOlivares.oro18k.compra ?? jsonRates.olivaresGroup.metales.oro18k.compra,
            venta: liveOlivares.oro18k.venta ?? jsonRates.olivaresGroup.metales.oro18k.venta,
          },
          oro14k: {
            ...jsonRates.olivaresGroup.metales.oro14k,
            compra: liveOlivares.oro14k.compra ?? jsonRates.olivaresGroup.metales.oro14k.compra,
            venta: liveOlivares.oro14k.venta ?? jsonRates.olivaresGroup.metales.oro14k.venta,
          },
        },
      };
    }
    if (overrides?.olivaresGroup?.enabled) {
      const o24 = overrides.olivaresGroup.oro24k;
      const o18 = overrides.olivaresGroup.oro18k;
      const o14 = overrides.olivaresGroup.oro14k;
      const hasAnyValue =
        o24.compra !== null ||
        o24.venta !== null ||
        o18.compra !== null ||
        o18.venta !== null ||
        o14.compra !== null ||
        o14.venta !== null;

      olivaresGroup = {
        ...olivaresGroup,
        configured: hasAnyValue,
        source_status: hasAnyValue ? 'Manual' : 'Sin definir',
        updatedAt: overrides.updatedAt,
        status: hasAnyValue ? 'manual' : 'configurable',
        metales: {
          oro24k: {
            ...olivaresGroup.metales.oro24k,
            compra: o24.compra,
            venta: o24.venta,
          },
          oro18k: {
            ...olivaresGroup.metales.oro18k,
            compra: o18.compra,
            venta: o18.venta,
          },
          oro14k: {
            ...olivaresGroup.metales.oro14k,
            compra: o14.compra,
            venta: o14.venta,
          },
        },
      };
    }

    const timestamps = [
      dolarBlue.updatedAt,
      oroInternacional.updated_at,
      bancoCiudadOro.updatedAt,
      olivaresGroup.updatedAt,
      jsonRates.updatedAt,
    ]
      .filter(Boolean)
      .sort();
    const latestUpdatedAt = timestamps[timestamps.length - 1] || jsonRates.updatedAt;

    return {
      ...jsonRates,
      updatedAt: latestUpdatedAt,
      dolarBlue,
      oroInternacional,
      bancoCiudadOro,
      olivaresGroup,
    };
  }, [config.display.timezone, jsonRates, liveBlue, liveOlivares, liveXaus, overrides]);

  const auditEntries = useMemo<BlockAuditEntry[]>(() => {
    const tz = config.display.timezone || BA_TIMEZONE;

    let olivaresEntry: BlockAuditEntry;
    if (overrides?.olivaresGroup?.enabled) {
      olivaresEntry = { blockLabel: 'Olivares', type: 'manual', statusText: 'Manual' };
    } else if (effectiveRates.olivaresGroup.status === 'live_api') {
      const hhmm = formatShortTime(effectiveRates.olivaresGroup.updatedAt, tz);
      olivaresEntry = {
        blockLabel: 'Olivares',
        type: 'live',
        statusText: hhmm ? `En vivo ${hhmm}` : 'En vivo',
      };
    } else if (effectiveRates.olivaresGroup.status === 'ok') {
      const hhmm = formatShortTime(effectiveRates.olivaresGroup.updatedAt, tz);
      olivaresEntry = {
        blockLabel: 'Olivares',
        type: 'file',
        statusText: hhmm ? `Web ${hhmm}` : 'Web',
      };
    } else {
      olivaresEntry = {
        blockLabel: 'Olivares',
        type: 'snapshot',
        statusText: effectiveRates.olivaresGroup.source_status || 'Ref. web',
      };
    }

    const bcEntry: BlockAuditEntry = overrides?.bancoCiudadOro?.enabled
      ? { blockLabel: 'Banco Ciudad', type: 'manual', statusText: 'Manual' }
      : effectiveRates.bancoCiudadOro.status === 'ok'
        ? { blockLabel: 'Banco Ciudad', type: 'file', statusText: 'Archivo' }
        : { blockLabel: 'Banco Ciudad', type: 'snapshot', statusText: 'Ref. inicial' };

    let oroEntry: BlockAuditEntry;
    if (effectiveRates.oroInternacional.spotSource === 'live_api') {
      const refIso =
        effectiveRates.oroInternacional.asOf || effectiveRates.oroInternacional.updated_at;
      const hhmm = formatShortTime(refIso, tz);
      const isStale = effectiveRates.oroInternacional.dataStateStatus === 'stale';
      oroEntry = {
        blockLabel: 'Oro',
        type: isStale ? 'file' : 'live',
        statusText: isStale
          ? hhmm
            ? `XAUS ${hhmm}`
            : 'XAUS diferido'
          : hhmm
            ? `En vivo ${hhmm}`
            : 'En vivo',
      };
    } else if (effectiveRates.oroInternacional.spotSource === 'file') {
      oroEntry = { blockLabel: 'Oro', type: 'file', statusText: 'Archivo XAUS' };
    } else {
      oroEntry = { blockLabel: 'Oro', type: 'snapshot', statusText: 'Ref. XAUS' };
    }

    let blueEntry: BlockAuditEntry;
    if (overrides?.dolarBlue?.enabled) {
      blueEntry = { blockLabel: 'Dólar Blue', type: 'manual', statusText: 'Manual' };
    } else if (effectiveRates.dolarBlue.status === 'live_api') {
      const hhmm = formatShortTime(effectiveRates.dolarBlue.updatedAt, tz);
      blueEntry = {
        blockLabel: 'Dólar Blue',
        type: 'live',
        statusText: hhmm ? `En vivo ${hhmm}` : 'En vivo',
      };
    } else if (effectiveRates.dolarBlue.status === 'ok') {
      blueEntry = { blockLabel: 'Dólar Blue', type: 'file', statusText: 'Archivo' };
    } else {
      blueEntry = { blockLabel: 'Dólar Blue', type: 'snapshot', statusText: 'Ref. inicial' };
    }

    return [olivaresEntry, bcEntry, oroEntry, blueEntry];
  }, [config.display.timezone, effectiveRates, overrides]);

  return {
    rates: effectiveRates,
    jsonRates,
    config,
    overrides,
    liveStatus,
    auditEntries,
    progress,
    refreshNow: fetchAll,
    applyOverrides,
    clearOverrides,
  };
}
