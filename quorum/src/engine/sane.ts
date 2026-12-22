/**
 * Weather services sometimes send nonsense. The Chinese model said -60° around Buenos Aires from 16 April to 4 May
 * 2024, and now and then it reports rain below zero. That is a broken feed and not a bad forecast, so it is
 * neither used nor marked.
 */
type Row = (number | null)[];
const FAR = 18; // degrees from the middle of all the others

export function sane<T extends { t?: Row; p?: Row }>(src: T[]): T[] {
  const T = src.flatMap((x) => (x.t ? [x.t] : [])), n = Math.max(0, ...T.map((r) => r.length)), mid = new Array<number | null>(n).fill(null);
  if (T.length > 3) for (let h = 0; h < n; h++) { const a = T.flatMap((r) => (r[h] == null || !Number.isFinite(r[h]) ? [] : [r[h]!])).sort((x, y) => x - y); if (a.length > 3) mid[h] = a[a.length >> 1]; }
  const odd = (y: number | null, h: number) => y != null && mid[h] != null && Math.abs(y - mid[h]!) > FAR;
  return src.map((x) => ({ ...x, ...(x.t?.some(odd) && { t: x.t.map((y, h) => (odd(y, h) ? null : y)) }), ...(x.p?.some((y) => y != null && y < 0) && { p: x.p.map((y) => (y != null && y < 0 ? 0 : y)) }) }));
}
