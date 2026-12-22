/** Airport weather reports, the way airports send them: "SADF 221700Z 09010KT 9999 -TSRA SCT030 31/23 Q1004=". */
import { STATIONS, type StationId } from '../engine/places';
import type { Report } from '../engine/fuse';
import type { Get } from './lightning';

/** Rain falling at the airport now. "VC" is in the vicinity and "RE" is recent: neither is rain here. */
export const isWet = (wx?: string | null) => (wx ?? '').split(/\s+/).some((x) => x && !/^(VC|RE)/.test(x) && /(RA|DZ|SN|SG|GR|GS|PL|SH|UP)/.test(x));
export const isStorm = (wx?: string | null) => (wx ?? '').split(/\s+/).some((x) => /TS/.test(x) && !/^(VC|RE)/.test(x));

const WX = /^(\+|-|VC|RE)?((MI|BC|PR|DR|BL|SH|TS|FZ)(DZ|RA|SN|SG|PL|GR|GS|UP|FG)*|(DZ|RA|SN|SG|PL|GR|GS|UP)+)$/;
export interface Metar { id: string; at: number; t: number | null; w: number | null; g: number | null; wx: string }
/** The report only gives the day of the month, so `now` settles which month it was. Anything after TEMPO or BECMG is a forecast, not a reading. */
export function parse(line: string, now: number): Metar | null {
  const m = /\b([A-Z]{4}) (\d\d)(\d\d)(\d\d)Z (.*)/.exec(line.trim()); if (!m) return null; const body = m[5].split(/ (?:NOSIG|TEMPO|BECMG|RMK)\b/)[0].replace(/=$/, ''), d = new Date(now * 1000);
  let at = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), +m[2], +m[3], +m[4]) / 1000; if (at > now + 7200) at = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, +m[2], +m[3], +m[4]) / 1000;
  const wind = /(?:^| )(?:\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?(KT|MPS)/.exec(body), k = wind?.[3] === 'MPS' ? 3.6 : 1.852, t = / (M?)(\d\d)\/(?:M?\d\d|\/\/)?(?= |$)/.exec(' ' + body), r1 = (x: number) => Math.round(x * 10) / 10;
  return { id: m[1], at, t: t ? (t[1] ? -1 : 1) * +t[2] : null, w: wind ? r1(+wind[1] * k) : null, g: wind?.[2] ? r1(+wind[2] * k) : null, wx: body.split(' ').filter((x) => WX.test(x)).join(' ') };
}
/** The latest report from one of the airports the app listens to, through MET Norway, which lets a web page ask. */
export async function hear(id: StationId, now: number, get: Get = fetch, signal?: AbortSignal): Promise<Report | null> {
  const r = await get(`https://api.met.no/weatherapi/tafmetar/1.0/metar.txt?icao=${id}`, { signal }); if (!r.ok) throw new Error(`airport ${r.status}`);
  const m = (await r.text()).split('\n').flatMap((l) => parse(l, now) ?? []).filter((x) => x.id === id && x.at <= now + 600).sort((a, b) => b.at - a.at)[0], s = STATIONS[id];
  return m && now - m.at < 5400 ? { at: m.at, t: m.t, w: m.w, g: m.g, wet: isWet(m.wx) || isStorm(m.wx), storm: isStorm(m.wx), elev: s.elev, name: s.name } : null;
}
