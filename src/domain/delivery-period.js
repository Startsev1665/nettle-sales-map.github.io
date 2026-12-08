export function parsePeriod(value) {
  const raw = String(value ?? '').trim();
  const exact = /^(\d{4})$/.exec(raw);
  const range = /^(\d{4})\s*[-–]\s*(\d{4})$/.exec(raw);
  if (exact) return { raw, kind: 'exact', startYear: +exact[1], endYear: +exact[1] };
  if (range && +range[1] <= +range[2]) return { raw, kind: 'range', startYear: +range[1], endYear: +range[2] };
  return { raw, kind: /\d{4}.*(?:…|\.\.\.)/.test(raw) ? 'open' : 'unknown', startYear: null, endYear: null };
}
export function periodYears(period) {
  if (period.startYear === null) return [];
  return Array.from({ length: period.endYear - period.startYear + 1 }, (_, i) => period.startYear + i);
}
