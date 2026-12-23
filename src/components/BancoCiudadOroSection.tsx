import {
  INGOT_KEYS,
  INGOT_LABELS,
  KARAT_KEYS,
  type BancoCiudadOroData,
} from '../types/rates';
import { formatARS } from '../utils/formatters';

interface BancoCiudadOroSectionProps {
  bancoCiudadOro: BancoCiudadOroData;
}

export function BancoCiudadOroSection({ bancoCiudadOro }: BancoCiudadOroSectionProps) {
  return (
    <section
      aria-labelledby="section-bc-oro"
      className="w-full flex flex-col justify-between pt-[clamp(10px,1.2vh,20px)] border-t border-[#93843F]/30"
    >
      {/* Editorial Section Heading */}
      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-[clamp(10px,1.1vh,16px)]">
        <h2
          id="section-bc-oro"
          className="font-serif text-[clamp(22px,2.4vmin,44px)] font-semibold tracking-[0.01em] leading-none text-black"
        >
          Banco Ciudad · Oro
        </h2>
        <span className="text-[clamp(11px,1.02vmin,19px)] font-normal text-[#66625A]">
          {bancoCiudadOro.source}
        </span>
      </div>

      {/* Content directly on pure #FFFFFF — balanced airy rhythm */}
      <div className="flex flex-col gap-[clamp(12px,1.4vh,22px)]">
        {/* Sub-section 1: Oro · Compra por gramo (24K, 18K, 14K descending) */}
        <div className="flex flex-col">
          <span className="text-[clamp(10px,0.95vmin,17px)] font-medium tracking-[0.15em] text-[#66625A] mb-[clamp(6px,0.85vh,12px)]">
            ORO · COMPRA POR GRAMO
          </span>

          <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#93843F]/24">
            {KARAT_KEYS.map((karat, idx) => (
              <div
                key={karat}
                className={`flex sm:flex-col items-baseline sm:items-start justify-between gap-1.5 py-2 sm:py-1 ${
                  idx === 0 ? 'sm:pr-4' : idx === 1 ? 'sm:px-4' : 'sm:pl-4'
                }`}
              >
                <span className="text-[clamp(15px,1.45vmin,26px)] font-semibold text-black">
                  {karat}
                </span>
                <span className="text-[clamp(18px,2vmin,36px)] font-bold tracking-[-0.025em] leading-none text-black tabular whitespace-nowrap">
                  {formatARS(bancoCiudadOro.oroCompraPorGramo[karat], 2)}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Fine 1px Antique Gold Divider */}
        <div className="h-[1px] w-full bg-[#93843F]/28" />

        {/* Sub-section 2: Lingotes · Venta (strictly 1 g, 10 g, 50 g — Oro fino 999,9) */}
        <div className="flex flex-col">
          <div className="flex items-baseline justify-between mb-[clamp(4px,0.7vh,10px)]">
            <span className="text-[clamp(10px,0.95vmin,17px)] font-medium tracking-[0.15em] text-[#66625A]">
              LINGOTES · VENTA
            </span>
            <span className="text-[clamp(10px,0.95vmin,17px)] font-medium tracking-[0.12em] text-[#66625A]">
              ORO FINO 999,9
            </span>
          </div>

          <div className="flex flex-col divide-y divide-[#93843F]/18">
            {INGOT_KEYS.map((ingotKey) => (
              <div
                key={ingotKey}
                className="flex items-baseline justify-between gap-4 py-[clamp(7px,0.9vh,16px)]"
              >
                <span className="text-[clamp(16px,1.55vmin,28px)] font-semibold text-black whitespace-nowrap">
                  {INGOT_LABELS[ingotKey]}
                </span>
                <span className="text-[clamp(18px,2.05vmin,38px)] font-bold tracking-[-0.025em] leading-none text-black tabular whitespace-nowrap">
                  {formatARS(bancoCiudadOro.lingotesVenta[ingotKey], 2)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
