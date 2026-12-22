export interface Place {
  id: string;
  name: string;
  region: string;
  lat: number;
  lon: number;
  elev: number;
  tz: string;
  /** Verification station whose reports settle the vote here. */
  station: StationId;
  /** Which diorama to build. */
  scene: SceneId;
  ski?: { base: number; mid: number; top: number };
}
export type SceneId = 'barrio' | 'river' | 'city' | 'mountain' | 'cape' | 'beach' | 'pampa' | 'chacra' | 'plain';
export type StationId = 'SADF' | 'SABE' | 'SAZS' | 'SAWE' | 'SULS' | 'SAZR';

export const STATIONS: Record<StationId, { lat: number; lon: number; elev: number; name: string; ghcnh: string }> = {
  SADF: { lat: -34.45, lon: -58.59, elev: 3, name: 'San Fernando', ghcnh: 'ARI0000SADF' },
  SABE: { lat: -34.56, lon: -58.42, elev: 6, name: 'Aeroparque', ghcnh: 'ARI0000SABE' },
  SAZS: { lat: -41.15, lon: -71.16, elev: 846, name: 'Bariloche airport', ghcnh: 'ARI0000SAZS' },
  SAWE: { lat: -53.78, lon: -67.75, elev: 20, name: 'Río Grande airport', ghcnh: 'ARI0000SAWE' },
  SULS: { lat: -34.86, lon: -55.09, elev: 29, name: 'Laguna del Sauce', ghcnh: 'UYI0000SULS' },
  SAZR: { lat: -36.59, lon: -64.28, elev: 192, name: 'Santa Rosa', ghcnh: 'ARI0000SAZR' },
};

/**
 * Airports nobody is looking at. When a service has free calls about to expire, they are spent here: the answer is known
 * a day later, so it learns who to trust at no cost.
 */
export const PRACTICE: Record<string, { lat: number; lon: number; elev: number; name: string }> = {
  SAEZ: { lat: -34.82, lon: -58.54, elev: 20, name: 'Ezeiza' }, SUMU: { lat: -34.84, lon: -56.03, elev: 32, name: 'Montevideo' }, SAAR: { lat: -32.9, lon: -60.78, elev: 25, name: 'Rosario' },
  SACO: { lat: -31.31, lon: -64.21, elev: 489, name: 'Córdoba' }, SAME: { lat: -32.83, lon: -68.79, elev: 704, name: 'Mendoza' }, SAZM: { lat: -37.93, lon: -57.57, elev: 21, name: 'Mar del Plata' },
  SAZN: { lat: -38.95, lon: -68.16, elev: 271, name: 'Neuquén' }, SAVC: { lat: -45.79, lon: -67.47, elev: 58, name: 'Comodoro Rivadavia' }, SAVE: { lat: -42.91, lon: -71.14, elev: 797, name: 'Esquel' },
  SAWG: { lat: -51.61, lon: -69.31, elev: 19, name: 'Río Gallegos' }, SAWH: { lat: -54.84, lon: -68.3, elev: 31, name: 'Ushuaia' }, SAZB: { lat: -38.72, lon: -62.17, elev: 75, name: 'Bahía Blanca' },
};

const BA = 'America/Argentina/Buenos_Aires';
export const PLACES: Place[] = [
  { id: 'benavidez', name: 'Benavídez', region: 'Buenos Aires', lat: -34.41, lon: -58.69, elev: 5, tz: BA, station: 'SADF', scene: 'barrio' },
  { id: 'san-isidro', name: 'San Isidro', region: 'Buenos Aires', lat: -34.49, lon: -58.56, elev: 18, tz: BA, station: 'SADF', scene: 'river' },
  { id: 'buenos-aires', name: 'Buenos Aires', region: 'Capital', lat: -34.6, lon: -58.4, elev: 25, tz: BA, station: 'SABE', scene: 'city' },
  { id: 'catedral', name: 'Villa Catedral', region: 'Bariloche', lat: -41.17, lon: -71.44, elev: 1030, tz: 'America/Argentina/Salta', station: 'SAZS', scene: 'mountain', ski: { base: 1030, mid: 1600, top: 2100 } },
  { id: 'rio-grande', name: 'Río Grande', region: 'Tierra del Fuego', lat: -53.79, lon: -67.7, elev: 9, tz: 'America/Argentina/Ushuaia', station: 'SAWE', scene: 'cape' },
  { id: 'punta-del-este', name: 'Punta del Este', region: 'Uruguay', lat: -34.95, lon: -54.94, elev: 10, tz: 'America/Montevideo', station: 'SULS', scene: 'beach' },
  { id: 'la-pampa', name: 'La Pampa', region: 'Santa Rosa', lat: -36.62, lon: -64.29, elev: 177, tz: 'America/Argentina/San_Luis', station: 'SAZR', scene: 'pampa' },
  // Between Chenaut and the Areco river, off Route 193. The nearest airport that reports is 65 km away.
  { id: 'el-chaja', name: 'El Chajá', region: 'Capilla del Señor', lat: -34.21, lon: -59.27, elev: 31, tz: BA, station: 'SADF', scene: 'chacra' },
];
/** What the app shipped with before it kept track of which built-in places someone has already been given. */
export const FIRST_SEVEN = ['benavidez', 'san-isidro', 'buenos-aires', 'catedral', 'rio-grande', 'punta-del-este', 'la-pampa'];
/** The saved list, brought up to date: built-in places take their latest details, and ones added since show up once. A place someone removed stays removed. */
export function withNew(saved: Place[], known: string[]): Place[] {
  if (!saved.length) return PLACES; const mine = saved.map((p) => PLACES.find((q) => q.id === p.id) ?? p); return [...mine, ...PLACES.filter((p) => !known.includes(p.id) && !mine.some((q) => q.id === p.id))];
}
/** The saved place someone is standing in, or close enough to share its weather. The position is only compared, never kept. */
export function nearest<T extends { lat: number; lon: number }>(l: T[], lat: number, lon: number, within = 25): T | null {
  const km = (p: T) => Math.hypot(p.lat - lat, (p.lon - lon) * Math.cos((lat * Math.PI) / 180)) * 111.2, p = l.reduce<T | null>((a, b) => (a && km(a) <= km(b) ? a : b), null); return p && km(p) <= within ? p : null;
}
