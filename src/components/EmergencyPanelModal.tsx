import { useEffect, useState, type FormEvent } from 'react';
import { Maximize2, Minimize2, RefreshCw, RotateCcw, X } from 'lucide-react';
import {
  INGOT_KEYS,
  INGOT_LABELS,
  KARAT_KEYS,
  type CotizacionesData,
  type EmergencyOverrides,
  type IngotKey,
  type KaratKey,
  type LiveFeedStatus,
  type SourceState,
} from '../types/rates';
import { BA_TIMEZONE, formatIsoToBuenosAires } from '../utils/formatters';

interface EmergencyPanelModalProps {
  isOpen: boolean;
  onClose: () => void;
  rates: CotizacionesData;
  jsonRates: CotizacionesData;
  overrides: EmergencyOverrides | null;
  liveStatus: LiveFeedStatus;
  refreshIntervalSeconds: number;
  onSaveOverrides: (overrides: EmergencyOverrides) => void;
  onClearOverrides: () => void;
  onRefreshNow: () => Promise<void>;
}

type ModalTab = 'olivares' | 'banco_ciudad' | 'sources' | 'display';

function stateLabel(state: SourceState): { text: string; tone: string } {
  switch (state) {
    case 'live_api':
      return { text: 'API en vivo', tone: 'text-[#3D5A36]' };
    case 'ok':
      return { text: 'Actualizado', tone: 'text-[#3D5A36]' };
    case 'manual':
      return { text: 'Manual local', tone: 'text-[#6E612C]' };
    case 'configurable':
      return { text: 'Configurable', tone: 'text-[#6E612C]' };
    case 'fallback':
      return { text: 'Respaldo 23/12/2026', tone: 'text-[#6E612C]' };
    case 'preserved_on_error':
      return { text: 'Conservado tras error', tone: 'text-[#8B3A32]' };
    case 'error':
    default:
      return { text: 'Sin conexión', tone: 'text-[#8B3A32]' };
  }
}

function parseOptionalPositive(raw: string): number | null {
  const cleaned = raw.replace(',', '.').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function parsePositiveOrFallback(raw: string, fallback: number): number {
  const parsed = parseOptionalPositive(raw);
  return parsed !== null ? parsed : fallback;
}

export function EmergencyPanelModal({
  isOpen,
  onClose,
  rates,
  jsonRates,
  overrides,
  liveStatus,
  refreshIntervalSeconds,
  onSaveOverrides,
  onClearOverrides,
  onRefreshNow,
}: EmergencyPanelModalProps) {
  const [activeTab, setActiveTab] = useState<ModalTab>('olivares');
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);

  // Olivares Group (24K, 18K, 14K) & Dólar Blue emergency state
  const [blueOverrideEnabled, setBlueOverrideEnabled] = useState<boolean>(false);
  const [blueCompra, setBlueCompra] = useState<string>('');
  const [blueVenta, setBlueVenta] = useState<string>('');
  const [o24Compra, setO24Compra] = useState<string>('');
  const [o24Venta, setO24Venta] = useState<string>('');
  const [o18Compra, setO18Compra] = useState<string>('');
  const [o18Venta, setO18Venta] = useState<string>('');
  const [o14Compra, setO14Compra] = useState<string>('');
  const [o14Venta, setO14Venta] = useState<string>('');

  // Banco Ciudad · Cotización Oro state (24K/18K/14K compra + 1 g, 10 g, 50 g lingotes)
  const [karatValues, setKaratValues] = useState<Record<KaratKey, string>>(() =>
    Object.fromEntries(KARAT_KEYS.map((k) => [k, ''])) as Record<KaratKey, string>
  );
  const [ingotValues, setIngotValues] = useState<Record<IngotKey, string>>(() =>
    Object.fromEntries(INGOT_KEYS.map((k) => [k, ''])) as Record<IngotKey, string>
  );

  const hydrateFromRates = (
    source: CotizacionesData,
    currentOverrides: EmergencyOverrides | null
  ) => {
    setBlueOverrideEnabled(Boolean(currentOverrides?.dolarBlue?.enabled));
    setBlueCompra(String(source.dolarBlue.compra));
    setBlueVenta(String(source.dolarBlue.venta));

    setO24Compra(
      source.olivaresGroup.metales.oro24k.compra !== null
        ? String(source.olivaresGroup.metales.oro24k.compra)
        : ''
    );
    setO24Venta(
      source.olivaresGroup.metales.oro24k.venta !== null
        ? String(source.olivaresGroup.metales.oro24k.venta)
        : ''
    );
    setO18Compra(
      source.olivaresGroup.metales.oro18k.compra !== null
        ? String(source.olivaresGroup.metales.oro18k.compra)
        : ''
    );
    setO18Venta(
      source.olivaresGroup.metales.oro18k.venta !== null
        ? String(source.olivaresGroup.metales.oro18k.venta)
        : ''
    );
    setO14Compra(
      source.olivaresGroup.metales.oro14k.compra !== null
        ? String(source.olivaresGroup.metales.oro14k.compra)
        : ''
    );
    setO14Venta(
      source.olivaresGroup.metales.oro14k.venta !== null
        ? String(source.olivaresGroup.metales.oro14k.venta)
        : ''
    );

    setKaratValues(
      Object.fromEntries(
        KARAT_KEYS.map((k) => [k, String(source.bancoCiudadOro.oroCompraPorGramo[k])])
      ) as Record<KaratKey, string>
    );
    setIngotValues(
      Object.fromEntries(
        INGOT_KEYS.map((k) => [k, String(source.bancoCiudadOro.lingotesVenta[k])])
      ) as Record<IngotKey, string>
    );
  };

  useEffect(() => {
    if (!isOpen) return;
    hydrateFromRates(rates, overrides);
    setSavedFeedback(null);
  }, [isOpen, rates, overrides]);

  useEffect(() => {
    const syncFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    syncFs();
    document.addEventListener('fullscreenchange', syncFs);
    return () => document.removeEventListener('fullscreenchange', syncFs);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be restricted in embedded preview iframes
    }
  };

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    await onRefreshNow();
    setIsRefreshing(false);
  };

  const handleSaveOlivaresAndBlue = (e: FormEvent) => {
    e.preventDefault();
    const o24c = parseOptionalPositive(o24Compra);
    const o24v = parseOptionalPositive(o24Venta);
    const o18c = parseOptionalPositive(o18Compra);
    const o18v = parseOptionalPositive(o18Venta);
    const o14c = parseOptionalPositive(o14Compra);
    const o14v = parseOptionalPositive(o14Venta);

    const hasOlivares =
      o24c !== null ||
      o24v !== null ||
      o18c !== null ||
      o18v !== null ||
      o14c !== null ||
      o14v !== null;

    onSaveOverrides({
      updatedAt: new Date().toISOString(),
      dolarBlue: blueOverrideEnabled
        ? {
            enabled: true,
            compra: parsePositiveOrFallback(blueCompra, rates.dolarBlue.compra),
            venta: parsePositiveOrFallback(blueVenta, rates.dolarBlue.venta),
          }
        : undefined,
      bancoCiudadOro: overrides?.bancoCiudadOro,
      olivaresGroup: hasOlivares
        ? {
            enabled: true,
            oro24k: { compra: o24c, venta: o24v },
            oro18k: { compra: o18c, venta: o18v },
            oro14k: { compra: o14c, venta: o14v },
          }
        : undefined,
    });
    setSavedFeedback('Precios guardados localmente en este dispositivo.');
  };

  const handleSaveBancoCiudad = (e: FormEvent) => {
    e.preventDefault();
    const nextKarats = Object.fromEntries(
      KARAT_KEYS.map((k) => [
        k,
        parsePositiveOrFallback(karatValues[k], rates.bancoCiudadOro.oroCompraPorGramo[k]),
      ])
    ) as Record<KaratKey, number>;

    const nextIngots = Object.fromEntries(
      INGOT_KEYS.map((k) => [
        k,
        parsePositiveOrFallback(ingotValues[k], rates.bancoCiudadOro.lingotesVenta[k]),
      ])
    ) as Record<IngotKey, number>;

    onSaveOverrides({
      updatedAt: new Date().toISOString(),
      dolarBlue: overrides?.dolarBlue,
      olivaresGroup: overrides?.olivaresGroup,
      bancoCiudadOro: {
        enabled: true,
        oroCompraPorGramo: nextKarats,
        lingotesVenta: nextIngots,
      },
    });
    setSavedFeedback('Banco Ciudad · Oro (24K/18K/14K y 1 g/10 g/50 g) guardado localmente.');
  };

  const handleResetAll = () => {
    onClearOverrides();
    hydrateFromRates(jsonRates, null);
    setSavedFeedback('Restaurados todos los valores automáticos.');
  };

  const anyManualActive = Boolean(
    overrides?.dolarBlue?.enabled ||
      overrides?.bancoCiudadOro?.enabled ||
      overrides?.olivaresGroup?.enabled
  );

  const jsonStatusEntries = Object.entries(jsonRates.sourcesStatus);
  const refreshMinutesLabel =
    refreshIntervalSeconds % 60 === 0
      ? `${refreshIntervalSeconds / 60} min`
      : `${refreshIntervalSeconds} s`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="emergency-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-white border border-[#C9BE98] shadow-2xl text-black overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#DCD4BC] bg-white">
          <div>
            <h2
              id="emergency-modal-title"
              className="font-serif text-2xl font-semibold text-black leading-tight"
            >
              Panel de Control de Emergencia
            </h2>
            <p className="text-xs text-[#52504B] mt-0.5">
              OG Olivares Group · Edición local y diagnóstico privado
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar panel"
            className="w-10 h-10 flex items-center justify-center text-[#52504B] hover:text-black hover:bg-[#FAF9F4] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Segmented Tabs */}
        <div className="flex flex-wrap items-center gap-1 px-6 pt-3 pb-3 border-b border-[#EFECE2] bg-[#FAF9F4]">
          <button
            type="button"
            onClick={() => {
              setActiveTab('olivares');
              setSavedFeedback(null);
            }}
            className={`px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'olivares' ? 'bg-black text-white' : 'text-black hover:bg-white'
            }`}
          >
            Olivares y Blue
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('banco_ciudad');
              setSavedFeedback(null);
            }}
            className={`px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'banco_ciudad' ? 'bg-black text-white' : 'text-black hover:bg-white'
            }`}
          >
            Banco Ciudad Oro
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('sources');
              setSavedFeedback(null);
            }}
            className={`px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'sources' ? 'bg-black text-white' : 'text-black hover:bg-white'
            }`}
          >
            Estado de fuentes
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('display');
              setSavedFeedback(null);
            }}
            className={`px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'display' ? 'bg-black text-white' : 'text-black hover:bg-white'
            }`}
          >
            Pantalla
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto flex-1">
          {activeTab === 'olivares' && (
            <form onSubmit={handleSaveOlivaresAndBlue} className="space-y-5">
              <div className="text-xs text-[#52504B] pb-2 border-b border-[#EFECE2]">
                {anyManualActive
                  ? `Edición local activa (${formatIsoToBuenosAires(overrides?.updatedAt, BA_TIMEZONE)})`
                  : 'Sin sobrescrituras locales activas. Dejá un campo vacío para mostrar "—".'}
              </div>

              {/* Olivares Group Block: 24K, 18K, 14K */}
              <div className="space-y-3">
                <h3 className="text-xs font-semibold tracking-wider text-black uppercase">
                  Olivares Group (por gramo · {rates.olivaresGroup.currency})
                </h3>
                <div className="grid grid-cols-[1fr_1fr_1fr] gap-3 items-center text-xs font-medium text-[#52504B]">
                  <span>Kilate</span>
                  <span>Compra / g</span>
                  <span>Venta / g</span>
                </div>

                {/* Oro 24K */}
                <div className="grid grid-cols-[1fr_1fr_1fr] gap-3 items-center">
                  <label htmlFor="o24-compra" className="text-sm font-semibold text-black">
                    Oro 24K <span className="text-xs font-normal text-[#52504B]">(999.9)</span>
                  </label>
                  <input
                    id="o24-compra"
                    type="number"
                    step="any"
                    placeholder="Ej. 158000"
                    value={o24Compra}
                    onChange={(e) => setO24Compra(e.target.value)}
                    className="w-full px-3 py-2 text-sm tabular border border-[#DCD4BC] focus:outline-none focus:border-[#92823E]"
                  />
                  <input
                    aria-label="Oro 24K Venta"
                    type="number"
                    step="any"
                    placeholder="Ej. 195000"
                    value={o24Venta}
                    onChange={(e) => setO24Venta(e.target.value)}
                    className="w-full px-3 py-2 text-sm tabular border border-[#DCD4BC] focus:outline-none focus:border-[#92823E]"
                  />
                </div>

                {/* Oro 18K */}
                <div className="grid grid-cols-[1fr_1fr_1fr] gap-3 items-center">
                  <label htmlFor="o18-compra" className="text-sm font-semibold text-black">
                    Oro 18K <span className="text-xs font-normal text-[#52504B]">(750)</span>
                  </label>
                  <input
                    id="o18-compra"
                    type="number"
                    step="any"
                    placeholder="Ej. 115000"
                    value={o18Compra}
                    onChange={(e) => setO18Compra(e.target.value)}
                    className="w-full px-3 py-2 text-sm tabular border border-[#DCD4BC] focus:outline-none focus:border-[#92823E]"
                  />
                  <input
                    aria-label="Oro 18K Venta"
                    type="number"
                    step="any"
                    placeholder="Ej. 148000"
                    value={o18Venta}
                    onChange={(e) => setO18Venta(e.target.value)}
                    className="w-full px-3 py-2 text-sm tabular border border-[#DCD4BC] focus:outline-none focus:border-[#92823E]"
                  />
                </div>

                {/* Oro 14K */}
                <div className="grid grid-cols-[1fr_1fr_1fr] gap-3 items-center">
                  <label htmlFor="o14-compra" className="text-sm font-semibold text-black">
                    Oro 14K <span className="text-xs font-normal text-[#52504B]">(585)</span>
                  </label>
                  <input
                    id="o14-compra"
                    type="number"
                    step="any"
                    placeholder="Ej. 82000"
                    value={o14Compra}
                    onChange={(e) => setO14Compra(e.target.value)}
                    className="w-full px-3 py-2 text-sm tabular border border-[#DCD4BC] focus:outline-none focus:border-[#92823E]"
                  />
                  <input
                    aria-label="Oro 14K Venta"
                    type="number"
                    step="any"
                    placeholder="Ej. 112000"
                    value={o14Venta}
                    onChange={(e) => setO14Venta(e.target.value)}
                    className="w-full px-3 py-2 text-sm tabular border border-[#DCD4BC] focus:outline-none focus:border-[#92823E]"
                  />
                </div>
              </div>

              {/* Optional Emergency Override for Dólar Blue */}
              <div className="space-y-3 pt-4 border-t border-[#EFECE2]">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold tracking-wider text-black uppercase">
                    Dólar Blue (Override de emergencia)
                  </h3>
                  <label className="inline-flex items-center gap-2 text-xs text-black cursor-pointer">
                    <input
                      type="checkbox"
                      checked={blueOverrideEnabled}
                      onChange={(e) => setBlueOverrideEnabled(e.target.checked)}
                      className="accent-[#92823E]"
                    />
                    Fijar manualmente
                  </label>
                </div>

                <div className="grid grid-cols-[1fr_1fr_1fr] gap-3 items-center">
                  <span className="text-sm font-semibold text-black">Dólar Blue</span>
                  <input
                    aria-label="Dólar Blue Compra"
                    type="number"
                    step="any"
                    disabled={!blueOverrideEnabled}
                    value={blueCompra}
                    onChange={(e) => setBlueCompra(e.target.value)}
                    className="w-full px-3 py-2 text-sm tabular border border-[#DCD4BC] disabled:bg-[#FAF9F4] disabled:text-[#7A756A] focus:outline-none focus:border-[#92823E]"
                  />
                  <input
                    aria-label="Dólar Blue Venta"
                    type="number"
                    step="any"
                    disabled={!blueOverrideEnabled}
                    value={blueVenta}
                    onChange={(e) => setBlueVenta(e.target.value)}
                    className="w-full px-3 py-2 text-sm tabular border border-[#DCD4BC] disabled:bg-[#FAF9F4] disabled:text-[#7A756A] focus:outline-none focus:border-[#92823E]"
                  />
                </div>
              </div>

              {savedFeedback && (
                <p className="text-xs font-medium text-[#3D5A36]">{savedFeedback}</p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#EFECE2]">
                <button
                  type="button"
                  onClick={handleResetAll}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-black border border-[#DCD4BC] hover:border-black transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Restaurar datos automáticos
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 text-xs font-semibold text-white bg-black hover:bg-[#92823E] transition-colors cursor-pointer"
                >
                  Guardar cambios locales
                </button>
              </div>
            </form>
          )}

          {activeTab === 'banco_ciudad' && (
            <form onSubmit={handleSaveBancoCiudad} className="space-y-5">
              <div className="text-xs text-[#52504B] pb-2 border-b border-[#EFECE2]">
                {overrides?.bancoCiudadOro?.enabled
                  ? `Override local activo para Banco Ciudad Oro (${formatIsoToBuenosAires(overrides.updatedAt, BA_TIMEZONE)})`
                  : 'Mostrando valores de cotizaciones.json / respaldo 23/12/2026.'}
              </div>

              {/* 1. Oro · Compra por gramo (24K, 18K, 14K) */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold tracking-wider text-black uppercase">
                  1. Oro · Compra por gramo (ARS)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {KARAT_KEYS.map((karat) => (
                    <div key={karat} className="flex flex-col gap-1.5">
                      <label
                        htmlFor={`bc-karat-${karat}`}
                        className="text-sm font-semibold text-black"
                      >
                        {karat}
                      </label>
                      <input
                        id={`bc-karat-${karat}`}
                        type="number"
                        step="0.01"
                        value={karatValues[karat]}
                        onChange={(e) =>
                          setKaratValues((prev) => ({ ...prev, [karat]: e.target.value }))
                        }
                        className="w-full px-3 py-2 text-sm tabular border border-[#DCD4BC] focus:outline-none focus:border-[#93843F]"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* 2. Lingotes · Venta (1 g, 10 g, 50 g) */}
              <div className="space-y-3 pt-3 border-t border-[#EFECE2]">
                <h3 className="text-xs font-semibold tracking-wider text-black uppercase">
                  2. Lingotes · Venta — Oro fino 999,9 (ARS)
                </h3>
                <div className="grid grid-cols-1 gap-3">
                  {INGOT_KEYS.map((ingotKey) => (
                    <div key={ingotKey} className="flex items-center justify-between gap-4">
                      <label
                        htmlFor={`bc-ingot-${ingotKey}`}
                        className="text-sm font-semibold text-black w-16 shrink-0"
                      >
                        {INGOT_LABELS[ingotKey]}
                      </label>
                      <input
                        id={`bc-ingot-${ingotKey}`}
                        type="number"
                        step="0.01"
                        value={ingotValues[ingotKey]}
                        onChange={(e) =>
                          setIngotValues((prev) => ({ ...prev, [ingotKey]: e.target.value }))
                        }
                        className="w-full px-3 py-2 text-sm tabular border border-[#DCD4BC] focus:outline-none focus:border-[#93843F]"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {savedFeedback && (
                <p className="text-xs font-medium text-[#3D5A36]">{savedFeedback}</p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#EFECE2]">
                <button
                  type="button"
                  onClick={handleResetAll}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-black border border-[#DCD4BC] hover:border-black transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Restaurar datos automáticos
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 text-xs font-semibold text-white bg-black hover:bg-[#92823E] transition-colors cursor-pointer"
                >
                  Guardar Banco Ciudad Oro
                </button>
              </div>
            </form>
          )}

          {activeTab === 'sources' && (
            <div className="space-y-4">
              {/* Browser Live API Status */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold tracking-wider text-black uppercase">
                  Conexiones en vivo del navegador (cada {refreshMinutesLabel})
                </h3>
                <div className="divide-y divide-[#EFECE2] border border-[#DCD4BC]">
                  {[
                    liveStatus.dolarBlue,
                    liveStatus.oroInternacional,
                    liveStatus.olivaresGroup,
                    liveStatus.cotizacionesJson,
                  ].map((entry) => {
                    const st = stateLabel(entry.state);
                    return (
                      <div key={entry.label} className="p-3.5 space-y-1">
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-sm font-semibold text-black">
                            {entry.label}
                          </span>
                          <span className={`text-xs font-semibold whitespace-nowrap ${st.tone}`}>
                            {st.text}
                          </span>
                        </div>
                        <p className="text-xs text-[#52504B]">{entry.detail}</p>
                        <p className="text-[11px] text-[#7A756A] tabular">
                          Último éxito: {formatIsoToBuenosAires(entry.lastSuccessAt, BA_TIMEZONE)} ·
                          Revisado: {formatIsoToBuenosAires(entry.lastCheckedAt, BA_TIMEZONE)}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* GitHub Actions / cotizaciones.json Upstream Status */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold tracking-wider text-black uppercase">
                  Estado registrado en ./cotizaciones.json (GitHub Actions)
                </h3>
                <div className="divide-y divide-[#EFECE2] border border-[#DCD4BC]">
                  {jsonStatusEntries.map(([key, entry]) => {
                    const st = stateLabel(entry.state);
                    return (
                      <div key={key} className="p-3.5 space-y-1">
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-sm font-semibold text-black">
                            {entry.label}
                          </span>
                          <span className={`text-xs font-semibold whitespace-nowrap ${st.tone}`}>
                            {st.text}
                          </span>
                        </div>
                        <p className="text-xs text-[#52504B]">{entry.detail}</p>
                        <p className="text-[11px] text-[#7A756A] tabular">
                          Último éxito: {formatIsoToBuenosAires(entry.lastSuccessAt, BA_TIMEZONE)} ·
                          Revisado: {formatIsoToBuenosAires(entry.lastCheckedAt, BA_TIMEZONE)}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={handleManualRefresh}
                  disabled={isRefreshing}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-black hover:bg-[#92823E] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                  {isRefreshing ? 'Consultando APIs...' : 'Actualizar ahora'}
                </button>
              </div>
            </div>
          )}

          {activeTab === 'display' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-4 p-4 border border-[#DCD4BC]">
                <div>
                  <h3 className="text-sm font-semibold text-black">Modo pantalla completa</h3>
                  <p className="text-xs text-[#52504B] mt-0.5">
                    Ideal para modo kiosco en tótem vertical 1080 × 2560 px o TV horizontal.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-black hover:bg-[#92823E] transition-colors whitespace-nowrap cursor-pointer"
                >
                  {isFullscreen ? (
                    <>
                      <Minimize2 className="w-3.5 h-3.5" />
                      Salir
                    </>
                  ) : (
                    <>
                      <Maximize2 className="w-3.5 h-3.5" />
                      Activar
                    </>
                  )}
                </button>
              </div>

              <div className="p-4 border border-[#DCD4BC] space-y-1">
                <h3 className="text-sm font-semibold text-black">Adaptación automática</h3>
                <p className="text-xs text-[#52504B]">
                  La pantalla se adapta automáticamente al 100% del viewport: 1 columna sin scroll
                  en tótem vertical, grilla editorial 2×2 en pantallas horizontales / TV y lectura
                  fluida en celular. Ciclo de refresco configurado: cada {refreshMinutesLabel}.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
