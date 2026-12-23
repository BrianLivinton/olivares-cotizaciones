export type SourceState =
  | 'live_api'
  | 'ok'
  | 'fallback'
  | 'preserved_on_error'
  | 'manual'
  | 'configurable'
  | 'error';

export type AuditBadgeType = 'live' | 'file' | 'manual' | 'snapshot';

export interface BlockAuditEntry {
  blockLabel: string;
  type: AuditBadgeType;
  statusText: string;
}

export type KaratKey = '24K' | '18K' | '14K';
export type IngotKey = '1g' | '10g' | '50g';

export const KARAT_KEYS: KaratKey[] = ['24K', '18K', '14K'];
export const INGOT_KEYS: IngotKey[] = ['1g', '10g', '50g'];

export const INGOT_LABELS: Record<IngotKey, string> = {
  '1g': '1 g',
  '10g': '10 g',
  '50g': '50 g',
};

export interface DolarBlueQuote {
  label: string;
  source: string;
  compra: number;
  venta: number;
  updatedAt: string;
  status: SourceState;
}

export type XausDataStateStatus = 'fresh' | 'stale' | 'unavailable';

export interface InternationalGoldQuote {
  label: string;
  spotUsd: number;
  spotSource: 'live_api' | 'file' | 'snapshot';
  spotSourceLabel: string;
  updated_at: string;
  dataStateStatus?: XausDataStateStatus;
  asOf?: string | null;
  change_24h_abs: number | null;
  change_24h_pct: number | null;
  ytd_return_pct: number | null;
  one_year_return_pct: number | null;
  volatility_30d_pct: number | null;
  marketMomentumSource: 'live' | 'snapshot';
  marketMomentumLabel: string;
  marketMomentumUpdatedAt: string;
  status: SourceState;
}

export interface BancoCiudadOroData {
  label: string;
  source: string;
  updatedAt: string;
  status: SourceState;
  oroCompraPorGramo: Record<KaratKey, number>;
  lingotesVenta: Record<IngotKey, number>;
}

export interface OlivaresMetalQuote {
  id: 'oro24k' | 'oro18k' | 'oro14k';
  label: string;
  purity: string;
  unit: string;
  compra: number | null;
  venta: number | null;
}

export interface SourceStatusEntry {
  label: string;
  ok: boolean;
  state: SourceState;
  lastSuccessAt: string | null;
  lastCheckedAt: string;
  detail: string;
}

export interface CotizacionesData {
  schemaVersion: string;
  updatedAt: string;
  timezone: string;
  dolarBlue: DolarBlueQuote;
  oroInternacional: InternationalGoldQuote;
  bancoCiudadOro: BancoCiudadOroData;
  olivaresGroup: {
    currency: 'ARS' | 'USD';
    displayMode: 'compra_venta' | 'unico';
    configured: boolean;
    source: string;
    source_status?: string;
    updatedAt: string;
    status: SourceState;
    metales: {
      oro24k: OlivaresMetalQuote;
      oro18k: OlivaresMetalQuote;
      oro14k: OlivaresMetalQuote;
    };
  };
  sourcesStatus: {
    dolarBlue: SourceStatusEntry;
    oroInternacional: SourceStatusEntry;
    bancoCiudadOro: SourceStatusEntry;
    olivaresGroup: SourceStatusEntry;
  };
}

export interface AppConfig {
  olivares_page_url: string;
  olivares_json_url: string;
  display: {
    refreshIntervalSeconds: number;
    timezone: string;
    olivaresDisplayMode: 'compra_venta' | 'unico';
    olivaresCurrency: 'ARS' | 'USD';
    disclaimer: string;
  };
  liveApis: {
    dolarBlueUrl: string;
    xausSpotUrl: string;
    xausIntradayUrl: string;
    xausHistoryUrl: string;
  };
}

export interface EmergencyOverrides {
  updatedAt: string;
  dolarBlue?: {
    enabled: boolean;
    compra: number;
    venta: number;
  };
  bancoCiudadOro?: {
    enabled: boolean;
    oroCompraPorGramo: Record<KaratKey, number>;
    lingotesVenta: Record<IngotKey, number>;
  };
  olivaresGroup?: {
    enabled: boolean;
    oro24k: { compra: number | null; venta: number | null };
    oro18k: { compra: number | null; venta: number | null };
    oro14k: { compra: number | null; venta: number | null };
  };
}

export interface LiveFeedStatus {
  dolarBlue: SourceStatusEntry;
  oroInternacional: SourceStatusEntry;
  olivaresGroup: SourceStatusEntry;
  cotizacionesJson: SourceStatusEntry;
}

export const TROY_OUNCE_IN_GRAMS = 31.1035;

export const DEFAULT_CONFIG: AppConfig = {
  olivares_page_url: 'https://www.olivaresgroup.com/',
  olivares_json_url: '',
  display: {
    refreshIntervalSeconds: 180,
    timezone: 'America/Argentina/Buenos_Aires',
    olivaresDisplayMode: 'compra_venta',
    olivaresCurrency: 'ARS',
    disclaimer: 'Valores de referencia sujetos a modificación sin previo aviso',
  },
  liveApis: {
    dolarBlueUrl: 'https://dolarapi.com/v1/dolares/blue',
    xausSpotUrl: 'https://xaus.com/api/v1/spot?compact=1',
    xausIntradayUrl: 'https://xaus.com/api/v1/intraday?symbol=xau&hours=24',
    xausHistoryUrl: 'https://xaus.com/api/v1/history',
  },
};

export const FALLBACK_COTIZACIONES: CotizacionesData = {
  schemaVersion: '3.2',
  updatedAt: '2026-12-23T11:28:58-03:00',
  timezone: 'America/Argentina/Buenos_Aires',
  dolarBlue: {
    label: 'Dólar Blue',
    source: 'Referencia Dólar Hoy',
    compra: 1685,
    venta: 1705,
    updatedAt: '2026-12-23T10:44:00-03:00',
    status: 'fallback',
  },
  oroInternacional: {
    label: 'Oro Internacional',
    spotUsd: 3582.0,
    spotSource: 'snapshot',
    spotSourceLabel: 'Ref. XAUS',
    updated_at: '2026-12-23T11:28:58-03:00',
    dataStateStatus: 'fresh',
    asOf: '2026-12-23T11:28:58-03:00',
    change_24h_abs: -17.39,
    change_24h_pct: -0.48,
    ytd_return_pct: -17.0,
    one_year_return_pct: -20.0,
    volatility_30d_pct: 31.1,
    marketMomentumSource: 'snapshot',
    marketMomentumLabel: 'Ref. XAUS · 23/12 11:28',
    marketMomentumUpdatedAt: '2026-12-23T11:28:58-03:00',
    status: 'fallback',
  },
  bancoCiudadOro: {
    label: 'Banco Ciudad · Oro',
    source: 'Subastas Online',
    updatedAt: '2026-12-23T10:44:00-03:00',
    status: 'fallback',
    oroCompraPorGramo: {
      '24K': 157890.75,
      '18K': 110523.52,
      '14K': 78945.37,
    },
    lingotesVenta: {
      '1g': 201393.0,
      '10g': 1975836.0,
      '50g': 9862251.0,
    },
  },
  olivaresGroup: {
    currency: 'ARS',
    displayMode: 'compra_venta',
    configured: true,
    source: 'olivaresgroup.com',
    source_status: 'Ref. web',
    updatedAt: '2026-12-23T11:28:58-03:00',
    status: 'fallback',
    metales: {
      oro24k: {
        id: 'oro24k',
        label: 'Oro 24K',
        purity: 'Ley 999.9',
        unit: 'g',
        compra: 151000,
        venta: 163000,
      },
      oro18k: {
        id: 'oro18k',
        label: 'Oro 18K',
        purity: 'Ley 750',
        unit: 'g',
        compra: 106000,
        venta: 117000,
      },
      oro14k: {
        id: 'oro14k',
        label: 'Oro 14K',
        purity: 'Ley 585',
        unit: 'g',
        compra: 80000,
        venta: 91000,
      },
    },
  },
  sourcesStatus: {
    dolarBlue: {
      label: 'Dólar Blue (dolarapi.com)',
      ok: false,
      state: 'fallback',
      lastSuccessAt: '2026-12-23T10:44:00-03:00',
      lastCheckedAt: '2026-12-23T11:28:58-03:00',
      detail: 'Snapshot inicial del 23/12/2026 10:44 hs.',
    },
    oroInternacional: {
      label: 'Oro Internacional (XAUS Gold Data API)',
      ok: false,
      state: 'fallback',
      lastSuccessAt: '2026-12-23T11:28:58-03:00',
      lastCheckedAt: '2026-12-23T11:28:58-03:00',
      detail: 'Ref. XAUS · 23/12 11:28:58.',
    },
    bancoCiudadOro: {
      label: 'Banco Ciudad · Cotización Oro (Subastas Online)',
      ok: false,
      state: 'fallback',
      lastSuccessAt: '2026-12-23T10:44:00-03:00',
      lastCheckedAt: '2026-12-23T11:28:58-03:00',
      detail: 'Referencia inicial 23/12/2026 (Oro 24K/18K/14K y Lingotes 1 g, 10 g y 50 g).',
    },
    olivaresGroup: {
      label: 'Olivares Group (olivaresgroup.com)',
      ok: true,
      state: 'fallback',
      lastSuccessAt: '2026-12-23T11:28:58-03:00',
      lastCheckedAt: '2026-12-23T11:28:58-03:00',
      detail: 'Ref. web verificada (24K, 18K y 14K). Editable desde panel oculto.',
    },
  },
};
