import type { CotizacionesData, OlivaresMetalQuote } from '../types/rates';
import { formatMetalPrice } from '../utils/formatters';

interface OlivaresCounterSectionProps {
  olivaresGroup: CotizacionesData['olivaresGroup'];
  displayModeOverride?: 'compra_venta' | 'unico';
}

export function OlivaresCounterSection({
  olivaresGroup,
  displayModeOverride,
}: OlivaresCounterSectionProps) {
  const mode = displayModeOverride || olivaresGroup.displayMode || 'compra_venta';
  const currency = olivaresGroup.currency || 'ARS';

  const metals: OlivaresMetalQuote[] = [
    olivaresGroup.metales.oro24k,
    olivaresGroup.metales.oro18k,
    olivaresGroup.metales.oro14k,
  ];

  const sourceCaption = olivaresGroup.source_status
    ? `${olivaresGroup.source_status} · ${currency} / g`
    : `Mostrador · ${currency} / g`;

  return (
    <section
      aria-labelledby="section-olivares"
      className="w-full flex flex-col justify-between bg-[#FAF9F6] border border-[#93843F]/30 border-t-[2px] border-t-[#93843F] px-[clamp(16px,2.2vw,36px)] py-[clamp(14px,1.6vh,26px)]"
    >
      {/* Protagonist Editorial Heading */}
      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-[clamp(8px,1vh,16px)] border-b border-[#93843F]/25">
        <h2
          id="section-olivares"
          className="font-serif text-[clamp(24px,2.65vmin,48px)] font-semibold tracking-[0.01em] leading-none text-black"
        >
          Cotización Olivares Group
        </h2>
        <span className="text-[clamp(11px,1.02vmin,19px)] font-normal text-[#66625A] tracking-[0.02em]">
          {sourceCaption}
        </span>
      </div>

      {/* Column Subheader */}
      {mode === 'compra_venta' ? (
        <div className="grid grid-cols-[1.15fr_1fr_1fr] items-center pt-[clamp(8px,1vh,14px)] pb-[clamp(4px,0.6vh,8px)]">
          <span className="text-[clamp(10px,0.95vmin,17px)] font-medium tracking-[0.15em] text-[#66625A]">
            ORO
          </span>
          <span className="text-[clamp(10px,0.95vmin,17px)] font-medium tracking-[0.15em] text-[#66625A] text-right pr-[clamp(10px,1.2vw,20px)]">
            COMPRA / G
          </span>
          <span className="text-[clamp(10px,0.95vmin,17px)] font-medium tracking-[0.15em] text-[#66625A] text-right pl-[clamp(10px,1.2vw,20px)]">
            VENTA / G
          </span>
        </div>
      ) : (
        <div className="grid grid-cols-[1.35fr_1fr] items-center pt-[clamp(8px,1vh,14px)] pb-[clamp(4px,0.6vh,8px)]">
          <span className="text-[clamp(10px,0.95vmin,17px)] font-medium tracking-[0.15em] text-[#66625A]">
            ORO
          </span>
          <span className="text-[clamp(10px,0.95vmin,17px)] font-medium tracking-[0.15em] text-[#66625A] text-right">
            VALOR / G
          </span>
        </div>
      )}

      {/* Metal Rows (24K, 18K, 14K) */}
      <div className="flex flex-col divide-y divide-[#92823E]/20">
        {metals.map((metal) => {
          const compraEmpty = metal.compra === null;
          const ventaEmpty = metal.venta === null;

          return (
            <article
              key={metal.id}
              className={
                mode === 'compra_venta'
                  ? 'grid grid-cols-[1.15fr_1fr_1fr] items-center py-[clamp(10px,1.4vh,26px)]'
                  : 'grid grid-cols-[1.35fr_1fr] items-center py-[clamp(10px,1.4vh,26px)]'
              }
            >
              <div className="flex flex-col gap-0.5 pr-2">
                <h3 className="text-[clamp(20px,2.25vmin,42px)] font-bold tracking-[-0.02em] leading-none text-black whitespace-nowrap">
                  {metal.label}
                </h3>
                <span className="text-[clamp(11px,1.02vmin,19px)] text-[#66625A] whitespace-nowrap">
                  {metal.purity}
                </span>
              </div>

              {mode === 'compra_venta' ? (
                <>
                  <div className="text-right pr-[clamp(10px,1.2vw,20px)]">
                    <p
                      className={`tracking-[-0.03em] leading-none tabular whitespace-nowrap ${
                        compraEmpty
                          ? 'text-[clamp(20px,2.1vmin,36px)] font-normal text-[#8A857C]'
                          : 'text-[clamp(21px,2.6vmin,50px)] font-bold text-black'
                      }`}
                    >
                      {formatMetalPrice(metal.compra, currency)}
                    </p>
                  </div>

                  <div className="text-right pl-[clamp(10px,1.2vw,20px)] border-l border-[#92823E]/20">
                    <p
                      className={`tracking-[-0.03em] leading-none tabular whitespace-nowrap ${
                        ventaEmpty
                          ? 'text-[clamp(20px,2.1vmin,36px)] font-normal text-[#8A857C]'
                          : 'text-[clamp(21px,2.6vmin,50px)] font-bold text-black'
                      }`}
                    >
                      {formatMetalPrice(metal.venta, currency)}
                    </p>
                  </div>
                </>
              ) : (
                <div className="text-right">
                  <p
                    className={`tracking-[-0.03em] leading-none tabular whitespace-nowrap ${
                      ventaEmpty
                        ? 'text-[clamp(20px,2.1vmin,36px)] font-normal text-[#8A857C]'
                        : 'text-[clamp(24px,3vmin,58px)] font-bold text-black'
                    }`}
                  >
                    {formatMetalPrice(metal.venta, currency)}
                  </p>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
