const AR_LOCALE = 'es-AR';
export const BA_TIMEZONE = 'America/Argentina/Buenos_Aires';

export function formatNumberAR(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return '—';
  return new Intl.NumberFormat(AR_LOCALE, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

/** Format Argentine pesos without space after $ (e.g. $1.705 or $157.890,75) */
export function formatARS(value: number | null | undefined, decimals = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `$${formatNumberAR(value, decimals)}`;
}

export function formatARSSmart(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const hasCents = Math.abs(value % 1) > 0.001;
  return formatARS(value, hasCents ? 2 : 0);
}

/** Format USD with Argentine decimal/thousand separators (e.g. USD 3.584,80) */
export function formatUSD(value: number | null | undefined, decimals = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `USD ${formatNumberAR(value, decimals)}`;
}

export function formatMetalPrice(
  value: number | null | undefined,
  currency: 'ARS' | 'USD'
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  if (currency === 'USD') {
    return formatUSD(value, 2);
  }
  return formatARSSmart(value);
}

export function formatSignedAR(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return '—';
  const absFormatted = formatNumberAR(Math.abs(value), decimals);
  if (value > 0.0001) return `+${absFormatted}`;
  if (value < -0.0001) return `-${absFormatted}`;
  return absFormatted;
}

export function formatVariation(variation: number): {
  text: string;
  direction: 'up' | 'down' | 'flat';
} {
  if (!Number.isFinite(variation) || Math.abs(variation) < 0.005) {
    return { text: '0,00%', direction: 'flat' };
  }
  const abs = formatNumberAR(Math.abs(variation), 2);
  if (variation > 0) {
    return { text: `+${abs}%`, direction: 'up' };
  }
  return { text: `-${abs}%`, direction: 'down' };
}

export function formatBuenosAiresDate(date: Date, timeZone = BA_TIMEZONE): string {
  const formatted = new Intl.DateTimeFormat(AR_LOCALE, {
    timeZone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function formatBuenosAiresTime(
  date: Date,
  timeZone = BA_TIMEZONE,
  withSeconds = true
): string {
  return new Intl.DateTimeFormat(AR_LOCALE, {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    second: withSeconds ? '2-digit' : undefined,
    hour12: false,
  }).format(date);
}

export function formatIsoToBuenosAires(
  iso: string | null | undefined,
  timeZone = BA_TIMEZONE
): string {
  if (!iso) return 'Sin registro';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return 'Sin registro';
  const dayMonth = new Intl.DateTimeFormat(AR_LOCALE, {
    timeZone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(parsed);
  const time = formatBuenosAiresTime(parsed, timeZone, false);
  return `${dayMonth} · ${time} hs`;
}
