import { useState } from 'react';
import { Settings } from 'lucide-react';
import { BancoCiudadOroSection } from './components/BancoCiudadOroSection';
import { DollarSection } from './components/DollarSection';
import { EmergencyPanelModal } from './components/EmergencyPanelModal';
import { InternationalGoldSection } from './components/InternationalGoldSection';
import { OlivaresCounterSection } from './components/OlivaresCounterSection';
import { SignageFooter } from './components/SignageFooter';
import { SignageHeader } from './components/SignageHeader';
import { useRatesData } from './hooks/useRatesData';

export default function App() {
  const {
    rates,
    jsonRates,
    config,
    overrides,
    liveStatus,
    auditEntries,
    progress,
    refreshNow,
    applyOverrides,
    clearOverrides,
  } = useRatesData();

  const [isPanelOpen, setIsPanelOpen] = useState(false);

  return (
    <div className="signage-shell select-none">
      {/* Header: OG Olivares Group Logo + Buenos Aires Date & Live Digital Clock */}
      <SignageHeader timezone={config.display.timezone} />

      {/*
        Strict Priority Order:
        - Vertical totem & mobile (1 column): 1 -> 2 -> 3 -> 4
        - Landscape desktop / TV (2x2 grid):
            Top-Left: 1. Cotización Olivares Group | Top-Right: 2. Banco Ciudad · Oro
            Bottom-Left: 3. Oro Internacional      | Bottom-Right: 4. Dólar Blue
      */}
      <main className="signage-grid">
        {/* 1. Protagonist: Cotización Olivares Group (24K, 18K, 14K) */}
        <OlivaresCounterSection
          olivaresGroup={rates.olivaresGroup}
          displayModeOverride={config.display.olivaresDisplayMode}
        />

        {/* 2. Banco Ciudad · Oro (24K/18K/14K + Lingotes 1g-100g) */}
        <BancoCiudadOroSection bancoCiudadOro={rates.bancoCiudadOro} />

        {/* 3. Oro Internacional (XAUS 2-column composition + 24K Gram conversion) */}
        <InternationalGoldSection
          oroInternacional={rates.oroInternacional}
          dolarBlue={rates.dolarBlue}
          timezone={config.display.timezone}
        />

        {/* 4. Dólar Blue */}
        <DollarSection dolarBlue={rates.dolarBlue} />
      </main>

      {/* Footer: 3-minute Gold Progress Bar + Honest Per-Block Audit + Disclaimer */}
      <SignageFooter
        progress={progress}
        disclaimer={config.display.disclaimer}
        auditEntries={auditEntries}
      />

      {/* Nearly Invisible Bottom-Right Emergency Control Gear */}
      <button
        type="button"
        onClick={() => setIsPanelOpen(true)}
        aria-label="Abrir panel de control de emergencia"
        title="Panel de control"
        className="fixed bottom-2.5 right-2.5 z-40 w-10 h-10 flex items-center justify-center text-[#92823E] opacity-[0.14] hover:opacity-85 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-[#92823E] transition-opacity duration-200 cursor-pointer"
      >
        <Settings className="w-5 h-5" />
      </button>

      {/* Hidden Emergency Panel Modal */}
      <EmergencyPanelModal
        isOpen={isPanelOpen}
        onClose={() => setIsPanelOpen(false)}
        rates={rates}
        jsonRates={jsonRates}
        overrides={overrides}
        liveStatus={liveStatus}
        refreshIntervalSeconds={config.display.refreshIntervalSeconds}
        onSaveOverrides={applyOverrides}
        onClearOverrides={clearOverrides}
        onRefreshNow={refreshNow}
      />
    </div>
  );
}
