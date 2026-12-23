import {
  TROY_OUNCE_IN_GRAMS,
  type DolarBlueQuote,
  type InternationalGoldQuote,
} from '../types/rates';
import {
  BA_TIMEZONE,
  formatARS,
  formatARSSmart,
  formatBuenosAiresTime,
  formatNumberAR,
  formatUSD,
} from '../utils/formatters';

interface InternationalGoldSectionProps {
  oroInternacional: InternationalGoldQuote;
  dolarBlue: DolarBlueQuote;
  timezone?: string;
}

function formatSignedPercent(value: number | null, decimals: number): string {
  if (value === null || !Number.isFinite(value)) return '—';
  const absFormatted = formatNumberAR(Math.abs(value), decimals);
  if (value > 0.0001) return `+${absFormatted} %`;
  if (value < -0.0001) return `-${absFormatted} %`;
  return `${absFormatted} %`;
}

function formatPillDelta(absVal: number | null, pctVal: number | null): {
  text: string;
  direction: 'up' | 'down' | 'flat';
} | null {
  if (
    (absVal === null || !Number.isFinite(absVal)) &&
    (pctVal === null || !Number.isFinite(pctVal))
  ) {
    return null;
  }

  const refVal = pctVal !== null && Number.isFinite(pctVal) ? pctVal : (absVal as number);
  const direction: 'up' | 'down' | 'flat' =
    refVal > 0.0001 ? 'up' : refVal < -0.0001 ? 'down' : 'flat';

  const sign = direction === 'up' ? '+' : direction === 'down' ? '-' : '';
  const absPart =
    absVal !== null && Number.isFinite(absVal)
      ? `${sign}USD ${formatNumberAR(Math.abs(absVal), 2)}`
      : '';
  const pctPart =
    pctVal !== null && Number.isFinite(pctVal)
      ? `${sign}${formatNumberAR(Math.abs(pctVal), 2)}%`
      : '';

  const text =
    absPart && pctPart ? `${absPart} (${pctPart})` : absPart || pctPart;

  return { text, direction };
}

function formatClockHMS(iso: string | null | undefined, tz: string): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  return formatBuenosAiresTime(parsed, tz, true);
}

function trendTextColor(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return 'text-[#66625A]';
  if (value > 0.0001) return 'text-[#3D5A40]';
  if (value < -0.0001) return 'text-[#8A3B36]';
  return 'text-black';
}

export function InternationalGoldSection({
  oroInternacional,
  dolarBlue,
  timezone = BA_TIMEZONE,
}: InternationalGoldSectionProps) {
  const spotUsd = oroInternacional.spotUsd;
  const usdPerGram24k = spotUsd / TROY_OUNCE_IN_GRAMS;
  const arsPerGram24k = usdPerGram24k * dolarBlue.venta;

  const pillData = formatPillDelta(
    oroInternacional.change_24h_abs,
    oroInternacional.change_24h_pct
  );

  const pillClasses =
    pillData?.direction === 'up'
      ? 'bg-[#3D5A40]/[0.09] border-[#3D5A40]/25 text-[#3D5A40]'
      : pillData?.direction === 'down'
        ? 'bg-[#8A3B36]/[0.09] border-[#8A3B36]/25 text-[#8A3B36]'
        : 'bg-[#66625A]/[0.08] border-[#66625A]/20 text-[#66625A]';

  const pillArrow =
    pillData?.direction === 'up' ? '▲' : pillData?.direction === 'down' ? '▼' : '';

  const updatedHMS = formatClockHMS(oroInternacional.updated_at, timezone);
  const asOfHMS = oroInternacional.asOf
    ? formatClockHMS(oroInternacional.asOf, timezone)
    : null;
  const isStale = oroInternacional.dataStateStatus === 'stale';
  const momentumIsSnapshot = oroInternacional.marketMomentumSource !== 'live';
  const spotIsLive = oroInternacional.spotSource === 'live_api';

  const momentumRows = [
    {
      label: 'Cambio 24h',
      value: formatSignedPercent(oroInternacional.change_24h_pct, 2),
      tone: trendTextColor(oroInternacional.change_24h_pct),
    },
    {
      label: 'Retorno YTD',
      value: formatSignedPercent(oroInternacional.ytd_return_pct, 1),
      tone: trendTextColor(oroInternacional.ytd_return_pct),
    },
    {
      label: 'Retorno 1 año',
      value: formatSignedPercent(oroInternacional.one_year_return_pct, 1),
      tone: trendTextColor(oroInternacional.one_year_return_pct),
    },
    {
      label: 'Volatilidad 30d',
      value:
        oroInternacional.volatility_30d_pct !== null &&
        Number.isFinite(oroInternacional.volatility_30d_pct)
          ? `${formatNumberAR(oroInternacional.volatility_30d_pct, 1)} %`
          : '—',
      tone: 'text-black',
    },
  ];

  return (
    <section
      aria-labelledby="section-oro-intl"
      className="w-full flex flex-col pt-[clamp(10px,1.2vh,20px)] border-t border-[#93843F]/30"
    >
      {/* Editorial Section Heading */}
      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-[clamp(10px,1.1vh,16px)]">
        <h2
          id="section-oro-intl"
          className="font-serif text-[clamp(22px,2.4vmin,44px)] font-semibold tracking-[0.01em] leading-none text-black"
        >
          Oro Internacional
        </h2>
        <span className="text-[clamp(11px,1.02vmin,19px)] font-normal text-[#66625A]">
          {oroInternacional.spotSourceLabel}
        </span>
      </div>

      {/* Top Two-Column XAUS Composition in OG Olivares Minimalist Aesthetic */}
      <div className="grid grid-cols-1 sm:grid-cols-[1.08fr_0.92fr] gap-x-[clamp(16px,2vw,32px)] gap-y-4 items-center">
        {/* Left Column: Protagonist Price + Variation Pill + Exact Timestamp */}
        <div className="flex flex-col items-start gap-[clamp(8px,1vh,14px)]">
          <span className="text-[clamp(10px,0.95vmin,17px)] font-medium tracking-[0.14em] text-[#66625A]">
            ORO INTERNACIONAL · XAU / USD
          </span>

          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
            <p className="text-[clamp(28px,3.3vmin,64px)] font-bold tracking-[-0.03em] leading-none text-black tabular whitespace-nowrap">
              {formatUSD(spotUsd, 2)}
            </p>
            <span className="text-[clamp(12px,1.1vmin,20px)] font-medium text-[#66625A] whitespace-nowrap">
              USD/oz
            </span>
          </div>

          {/* Sober Luxury Variation Pill */}
          {pillData && (
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[clamp(12px,1.12vmin,20px)] font-semibold tabular whitespace-nowrap ${pillClasses}`}
              >
                {pillArrow && (
                  <span className="text-[0.7em] leading-none" aria-hidden="true">
                    {pillArrow}
                  </span>
                )}
                <span>{pillData.text}</span>
              </span>
              {spotIsLive && momentumIsSnapshot && (
                <span className="text-[clamp(10px,0.88vmin,15px)] text-[#66625A] whitespace-nowrap">
                  {oroInternacional.marketMomentumLabel}
                </span>
              )}
            </div>
          )}

          {/* Exact Update Timestamp (+ discreet real as_of when XAUS reports stale) */}
          <p className="text-[clamp(11px,1vmin,18px)] text-[#66625A] tabular">
            {isStale ? (
              <>
                Última lectura{' '}
                <strong className="font-medium text-black">{asOfHMS || updatedHMS}</strong>{' '}
                <span className="text-[#8F7E36]">· Diferido</span>
              </>
            ) : (
              <>
                Actualizado <strong className="font-medium text-black">{updatedHMS}</strong>
              </>
            )}
          </p>
        </div>

        {/* Right Column: MOMENTO DEL MERCADO Minimalist Ivory Card */}
        <div className="w-full bg-[#FAF9F6] border border-[#93843F]/30 px-[clamp(14px,1.6vw,24px)] py-[clamp(12px,1.3vh,20px)]">
          <div className="flex flex-col gap-0.5 pb-[clamp(6px,0.75vh,10px)] border-b border-[#92823E]/25">
            <h3 className="text-[clamp(10px,0.95vmin,17px)] font-semibold tracking-[0.15em] text-[#8F7E36]">
              MOMENTO DEL MERCADO
            </h3>
            <span className="text-[clamp(10px,0.85vmin,15px)] text-[#66625A] tabular">
              {oroInternacional.marketMomentumLabel}
            </span>
          </div>

          <div className="divide-y divide-[#92823E]/18">
            {momentumRows.map((row) => (
              <div
                key={row.label}
                className="flex items-baseline justify-between gap-3 py-[clamp(6px,0.7vh,11px)]"
              >
                <span className="text-[clamp(12px,1.08vmin,19px)] font-normal text-[#262420] whitespace-nowrap">
                  {row.label}
                </span>
                <span
                  className={`text-[clamp(13px,1.2vmin,22px)] font-semibold tabular whitespace-nowrap ${row.tone}`}
                >
                  {row.value}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Row: Auto-Calculated Gram 24K USD & Estimated ARS (tightly anchored, zero void) */}
      <div className="grid grid-cols-2 mt-[clamp(12px,1.4vh,22px)] pt-[clamp(10px,1.2vh,18px)] border-t border-[#92823E]/25">
        <div className="flex flex-col gap-0.5 pr-[clamp(12px,1.8vw,28px)] border-r border-[#92823E]/22">
          <span className="text-[clamp(10px,0.95vmin,17px)] font-medium tracking-[0.14em] text-[#66625A]">
            GRAMO 24K · USD
          </span>
          <p className="text-[clamp(20px,2.25vmin,44px)] font-bold tracking-[-0.03em] leading-none text-black tabular whitespace-nowrap">
            {formatUSD(usdPerGram24k, 2)}
          </p>
          <span className="text-[clamp(10px,0.9vmin,16px)] text-[#66625A] tabular">
            {formatUSD(spotUsd, 2)} ÷ 31,1035 g
          </span>
        </div>

        <div className="flex flex-col gap-0.5 pl-[clamp(12px,1.8vw,28px)]">
          <span className="text-[clamp(10px,0.95vmin,17px)] font-medium tracking-[0.14em] text-[#66625A]">
            ESTIMADO · ARS / G
          </span>
          <p className="text-[clamp(20px,2.25vmin,44px)] font-bold tracking-[-0.03em] leading-none text-black tabular whitespace-nowrap">
            {formatARS(arsPerGram24k, 0)}
          </p>
          <span className="text-[clamp(10px,0.9vmin,16px)] text-[#66625A] tabular">
            {formatUSD(usdPerGram24k, 2)} × Blue Venta ({formatARSSmart(dolarBlue.venta)})
          </span>
        </div>
      </div>
    </section>
  );
}
