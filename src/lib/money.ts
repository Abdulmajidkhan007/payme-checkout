const formatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

/** Formats an amount in tiyin as "1,234.50 UZS". */
export function formatTiyin(tiyin: number): string {
  return `${formatter.format(tiyin / 100)} UZS`;
}
