import type { DolarBlueQuote } from '../types/rates';
import { formatARSSmart } from '../utils/formatters';

interface DollarSectionProps {
  dolarBlue: DolarBlueQuote;
}

export function DollarSection({ dolarBlue }: DollarSectionProps) {
  return (
    <section
      aria-labelledby="section-dolar-blue"
      className="w-full flex flex-col pt-[clamp(10px,1.2vh,20px)] border-t border-[#92823E]/30"
    >
      {/* Editorial Section Heading */}
      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-[clamp(10px,1.1vh,16px)]">
        <h2
          id="section-dolar-blue"
          className="font-serif text-[clamp(22px,2.4vmin,44px)] font-semibold tracking-[0.01em] leading-none text-black"
        >
          Dólar Blue
        </h2>
        <span className="text-[clamp(11px,1.02vmin,19px)] font-normal text-[#66625A]">
          {dolarBlue.source}
        </span>
      </div>

      {/* Pure White Spacious Compra / Venta Columns with Single Fine Gold Center Rule */}
      <div className="w-full flex-1 grid grid-cols-2 items-center">
        {/* Compra */}
        <div className="flex flex-col items-center justify-center py-[clamp(16px,2vh,32px)] px-[clamp(10px,1.8vw,28px)] border-r border-[#92823E]/25">
          <span className="text-[clamp(11px,1vmin,18px)] font-medium tracking-[0.16em] text-[#66625A] mb-[clamp(6px,0.9vh,14px)]">
            COMPRA
          </span>
          <p className="text-[clamp(30px,4.1vmin,76px)] font-bold tracking-[-0.03em] leading-none text-black tabular whitespace-nowrap">
            {formatARSSmart(dolarBlue.compra)}
          </p>
        </div>

        {/* Venta */}
        <div className="flex flex-col items-center justify-center py-[clamp(16px,2vh,32px)] px-[clamp(10px,1.8vw,28px)]">
          <span className="text-[clamp(11px,1vmin,18px)] font-medium tracking-[0.16em] text-[#66625A] mb-[clamp(6px,0.9vh,14px)]">
            VENTA
          </span>
          <p className="text-[clamp(30px,4.1vmin,76px)] font-bold tracking-[-0.03em] leading-none text-black tabular whitespace-nowrap">
            {formatARSSmart(dolarBlue.venta)}
          </p>
        </div>
      </div>
    </section>
  );
}
