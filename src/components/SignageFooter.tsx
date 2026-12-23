import type { AuditBadgeType, BlockAuditEntry } from '../types/rates';

interface SignageFooterProps {
  progress: number;
  disclaimer: string;
  auditEntries: BlockAuditEntry[];
}

function dotColor(type: AuditBadgeType): string {
  switch (type) {
    case 'live':
      return 'bg-[#3D5A40]';
    case 'manual':
      return 'bg-[#92823E]';
    case 'file':
      return 'bg-[#4A4740]';
    case 'snapshot':
    default:
      return 'bg-[#B5B0A4]';
  }
}

export function SignageFooter({
  progress,
  disclaimer,
  auditEntries,
}: SignageFooterProps) {
  return (
    <footer className="w-full flex flex-col gap-[clamp(8px,1vh,14px)] shrink-0 pt-1 pb-1 pr-10">
      {/* Ultra-fine Gold Refresh Progress Bar (3-minute cycle) */}
      <div
        className="w-full h-[2px] bg-[#92823E]/18 overflow-hidden"
        role="progressbar"
        aria-label="Próxima actualización automática"
        aria-valuenow={Math.round(progress * 100)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="h-full w-full bg-[#92823E] origin-left transition-transform duration-200 ease-linear"
          style={{ transform: `scaleX(${progress})` }}
        />
      </div>

      {/* Discrete Honest Source Audit + Sober Disclaimer — never clipped */}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-[clamp(11px,1vmin,17px)] leading-[1.45] text-[#66625A]">
        <div className="flex flex-wrap items-center gap-x-[clamp(10px,1.4vw,22px)] gap-y-1 tabular">
          {auditEntries.map((entry) => (
            <span
              key={entry.blockLabel}
              className="inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <span
                className={`w-[5px] h-[5px] rounded-full shrink-0 ${dotColor(entry.type)}`}
                aria-hidden="true"
              />
              <span className="text-black font-medium">{entry.blockLabel}:</span>
              <span>{entry.statusText}</span>
            </span>
          ))}
        </div>

        <p className="text-[clamp(11px,0.98vmin,17px)] leading-[1.45] text-[#76726A]">
          {disclaimer}
        </p>
      </div>
    </footer>
  );
}
