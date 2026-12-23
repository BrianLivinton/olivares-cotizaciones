import { useEffect, useState } from 'react';
import {
  BA_TIMEZONE,
  formatBuenosAiresDate,
  formatBuenosAiresTime,
} from '../utils/formatters';

interface SignageHeaderProps {
  timezone?: string;
}

export function SignageHeader({ timezone = BA_TIMEZONE }: SignageHeaderProps) {
  const [now, setNow] = useState<Date>(() => new Date());
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const dateText = formatBuenosAiresDate(now, timezone);
  const timeText = formatBuenosAiresTime(now, timezone, true);

  return (
    <header className="signage-header w-full flex flex-col shrink-0">
      <div className="signage-header-top">
        {/* Protagonist Top-Center Brand Mark (Untitled-1.png cropped flush, 1682x296) */}
        <div className="w-full flex items-center justify-center shrink-0">
          {!logoFailed ? (
            <img
              src="./logo-olivares.png"
              alt="OG Olivares Group"
              width={1682}
              height={296}
              decoding="async"
              fetchPriority="high"
              referrerPolicy="no-referrer"
              onError={() => setLogoFailed(true)}
              className="signage-logo select-none"
            />
          ) : (
            <div className="flex items-center gap-3 select-none" aria-label="OG Olivares Group">
              <span className="font-sans text-[clamp(34px,4.8vh,84px)] font-bold tracking-[-0.07em] leading-none text-[#93843F]">
                OG
              </span>
              <span className="font-sans text-[clamp(20px,2.7vh,44px)] tracking-[0.06em] leading-none text-[#93843F]">
                <strong className="font-bold">OLIVARES</strong>{' '}
                <span className="font-normal">GROUP</span>
              </span>
            </div>
          )}
        </div>

        {/* Symmetrical Date & Buenos Aires Digital Clock Row Below Logo */}
        <div className="signage-header-meta">
          <p className="text-[clamp(12px,1.18vmin,24px)] font-medium tracking-[0.01em] text-black">
            {dateText}
          </p>
          <div className="flex items-baseline gap-2.5 shrink-0">
            <span className="text-[clamp(10px,0.92vmin,17px)] font-medium tracking-[0.14em] text-[#66625A]">
              BUENOS AIRES
            </span>
            <time
              dateTime={now.toISOString()}
              className="text-[clamp(18px,2.1vmin,36px)] font-semibold tracking-[-0.02em] leading-none text-black tabular"
            >
              {timeText}
            </time>
          </div>
        </div>
      </div>

      {/* Single Ultra-Fine Antique Gold Rule with Minimal Center Diamond */}
      <div className="w-full flex items-center gap-4">
        <div className="h-[1px] flex-1 bg-[#93843F]/28" />
        <div className="w-[5px] h-[5px] rotate-45 bg-[#93843F]/75 shrink-0" />
        <div className="h-[1px] flex-1 bg-[#93843F]/28" />
      </div>
    </header>
  );
}
