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
export type SceneId = 'delta' | 'river' | 'city' | 'mountain' | 'cape' | 'beach' | 'pampa' | 'plain';
export type StationId = 'SADF' | 'SABE' | 'SAZS' | 'SAWE' | 'SULS' | 'SAZR';

export const STATIONS: Record<StationId, { lat: number; lon: number; elev: number; name: string; ghcnh: string }> = {
  SADF: { lat: -34.45, lon: -58.59, elev: 3, name: 'San Fernando', ghcnh: 'ARI0000SADF' },
  SABE: { lat: -34.56, lon: -58.42, elev: 6, name: 'Aeroparque', ghcnh: 'ARI0000SABE' },
  SAZS: { lat: -41.15, lon: -71.16, elev: 846, name: 'Bariloche airport', ghcnh: 'ARI0000SAZS' },
  SAWE: { lat: -53.78, lon: -67.75, elev: 20, name: 'Río Grande airport', ghcnh: 'ARI0000SAWE' },
  SULS: { lat: -34.86, lon: -55.09, elev: 29, name: 'Laguna del Sauce', ghcnh: 'UYI0000SULS' },
  SAZR: { lat: -36.59, lon: -64.28, elev: 192, name: 'Santa Rosa', ghcnh: 'ARI0000SAZR' },
};

const BA = 'America/Argentina/Buenos_Aires';
export const PLACES: Place[] = [
  { id: 'benavidez', name: 'Benavídez', region: 'Buenos Aires', lat: -34.41, lon: -58.69, elev: 5, tz: BA, station: 'SADF', scene: 'delta' },
  { id: 'san-isidro', name: 'San Isidro', region: 'Buenos Aires', lat: -34.49, lon: -58.56, elev: 18, tz: BA, station: 'SADF', scene: 'river' },
  { id: 'buenos-aires', name: 'Buenos Aires', region: 'Ciudad', lat: -34.6, lon: -58.4, elev: 25, tz: BA, station: 'SABE', scene: 'city' },
  { id: 'catedral', name: 'Villa Catedral', region: 'Bariloche', lat: -41.17, lon: -71.44, elev: 1030, tz: 'America/Argentina/Salta', station: 'SAZS', scene: 'mountain', ski: { base: 1030, mid: 1600, top: 2100 } },
  { id: 'rio-grande', name: 'Río Grande', region: 'Tierra del Fuego', lat: -53.79, lon: -67.7, elev: 9, tz: 'America/Argentina/Ushuaia', station: 'SAWE', scene: 'cape' },
  { id: 'punta-del-este', name: 'Punta del Este', region: 'Uruguay', lat: -34.95, lon: -54.94, elev: 10, tz: 'America/Montevideo', station: 'SULS', scene: 'beach' },
  { id: 'la-pampa', name: 'La Pampa', region: 'Santa Rosa', lat: -36.62, lon: -64.29, elev: 177, tz: 'America/Argentina/San_Luis', station: 'SAZR', scene: 'pampa' },
];
