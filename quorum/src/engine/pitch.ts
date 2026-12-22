/**
 * One paragraph on why these are the days to be there. Every number in it comes from the outlook;
 * what the numbers are good for depends on the place, so that part is written place by place.
 */
import type { Plan, Stretch } from './outlook';
import { sunTimes } from './sun';
import { cap, clock, dates, deg, tempNum, tr, wind } from './words';

export interface Spot { id: string; name: string; lat: number; lon: number }
type Say = [en: string, es: string];
/** Sea off Punta del Este, by month, from December to May. The rest of the year nobody swims. */
const SEA: Record<number, number> = { 0: 22, 1: 23, 2: 22, 3: 20, 4: 17, 11: 20 };
/** [from this afternoon temperature up, what those days are good for], warmest first. */
const USE: Record<string, [number, Say][]> = {
  benavidez: [[27, ['pool days and dinner outside', 'días de pileta y cena afuera']], [20, ['lunch in the garden without the heavy heat', 'para almorzar en el jardín sin calor pesado']], [-99, ['jacket weather, with a fire at night', 'de campera, con fuego a la noche']]],
  'san-isidro': [[27, ['the river by day and the coast once the sun drops', 'río de día y costa cuando baja el sol']], [20, ['just right for walking the old town and the riverside', 'justo para caminar el casco histórico y la costa']], [-99, ['the old town with a coat on', 'casco histórico con abrigo']]],
  'buenos-aires': [[27, ['museums after lunch, streets in the evening', 'museos después de almorzar y calle al atardecer']], [19, ['comfortable for walking the city all day', 'cómodo para caminar la ciudad todo el día']], [-99, ['coat weather, made for cafés and theatres', 'de abrigo, para cafés y teatros']]],
  catedral: [[17, ['warm enough for the trails and the lake, with a coat for the evening', 'alcanza para los senderos y el lago, con abrigo para la noche']], [10, ['good for walking lower down, cold up top', 'para caminar abajo, con frío arriba']], [-99, ['for the snow and not for the trails', 'para la nieve y no para los senderos']]],
  'rio-grande': [[12, ['as mild as the island gets, with a windbreaker always at hand', 'lo más templado que da la isla, siempre con rompevientos']], [5, ['cold, and fine with a few layers', 'frío, y se lleva bien con varias capas']], [-99, ['deep winter, best kept short', 'pleno invierno, mejor una visita corta']]],
  'la-pampa': [[30, ['the field early and late, shade at midday', 'campo temprano y al final de la tarde, sombra al mediodía']], [19, ['good for a whole day out in the field', 'para pasar el día entero en el campo']], [-99, ['cold mornings that open up by midday', 'mañanas frías que se abren al mediodía']]],
  'el-chaja': [[27, ['ride early, find shade at midday, light the asado at sunset', 'cabalgata temprano, sombra al mediodía y asado cuando baja el sol']], [19, ['made for riding and long lunches under the trees', 'para andar a caballo y almorzar largo bajo los árboles']], [-99, ['open-field walks and a fire at night', 'caminatas a campo abierto y fuego a la noche']]],
};
const ANYWHERE: [number, Say][] = [[27, ['warm days to be outside, with shade at midday', 'días cálidos para estar afuera, con sombra al mediodía']], [18, ['comfortable for being outside all day', 'cómodo para estar afuera todo el día']], [-99, ['cool, so bring a coat', 'fresco: llevá abrigo']]];
function use(p: Spot, hi: number, m: number): string {
  if (p.id === 'punta-del-este') { const sea = SEA[m]; return hi >= 23 && sea >= 20 ? tr(`beach days, with the sea at about ${deg(sea)}`, `días de playa, con el mar a unos ${deg(sea)}`) : hi >= 17 ? tr('too cool to swim, lovely for long walks on the sand', 'fresco para meterse, lindo para caminar por la playa') : tr('the quiet season, windy and cold', 'temporada tranquila, con viento y frío'); }
  return tr(...(USE[p.id] ?? ANYWHERE).find(([t]) => hi >= t)![1]);
}

/** Over a week or more, days with rain can be counted. On a short trip a chance per day says more than "one of three". */
export const perDay = (wet: number, n: number) => Math.max(5, Math.round((wet / n) * 20) * 5);

export function pitch(p: Spot, utc: number, { all, best: s, n }: Plan): string {
  const avg = (f: (x: Stretch) => number) => all.reduce((a, x) => a + f(x), 0) / all.length, gain = s.parts.map((v, k) => v - avg((x) => x.parts[k])), k = gain.reduce((m, g, i) => (g > gain[m] ? i : m), 0), top = (f: (x: Stretch) => number, slack: number) => all.every((x) => f(x) >= f(s) - slack);
  const count = n >= 8, wet = count ? Math.round(s.wetDays) : perDay(s.wetDays, n), usual = count ? Math.round(avg((x) => x.wetDays)) : perDay(avg((x) => x.wetDays), n), hi = avg((x) => x.hi), hot = s.hi >= hi, out: string[] = [];
  let warmth = true;
  if (all.length === 1) out.push(tr(`Your dates leave room for these ${n} days in ${p.name} and no others.`, `Tus fechas dan justo para estos ${n} días en ${p.name}.`));
  else if (gain[k] < 0.006) out.push(tr(`The weather in ${p.name} hardly changes between your dates, so go when it suits you. These come out just ahead.`, `El tiempo en ${p.name} casi no cambia entre tus fechas: andá cuando te quede cómodo. Estos días quedan apenas adelante.`));
  else if (k === 0) {
    const rain = count ? (usual > wet ? tr(`rain on about ${wet} of the ${n}, when ${usual} is usual`, `llueve en unos ${wet} de los ${n}, cuando lo normal son ${usual}`) : tr(`rain on about ${wet} of the ${n}`, `llueve en unos ${wet} de los ${n}`)) : usual > wet ? tr(`a ${wet}% chance of rain each day, when ${usual}% is usual`, `${wet}% de probabilidad de lluvia por día, cuando lo normal es ${usual}%`) : tr(`about a ${wet}% chance of rain each day`, `cerca de ${wet}% de probabilidad de lluvia por día`);
    out.push(top((x) => x.wetDays, n * 0.01) ? tr(`Between your dates, these are the driest ${n} days in ${p.name}: ${rain}.`, `Entre tus fechas, son los ${n} días más secos en ${p.name}: ${rain}.`) : tr(`These ${n} days are drier than most of your dates in ${p.name}: ${rain}.`, `Son ${n} días más secos que la mayoría de tus fechas en ${p.name}: ${rain}.`));
  } else if (k === 1) {
    if (hot) out.push(top((x) => -x.hi, 0.3) ? tr(`Between your dates, these are the warmest ${n} days in ${p.name}.`, `Entre tus fechas, son los ${n} días más cálidos en ${p.name}.`) : tr(`These ${n} days are warmer than most of your dates in ${p.name}.`, `Son ${n} días más cálidos que la mayoría de tus fechas en ${p.name}.`));
    else { warmth = false; out.push(tr(`The heat in ${p.name} lets up: afternoons near ${deg(s.hi)}, when your other dates are closer to ${deg(hi)}.`, `El calor en ${p.name} afloja: tardes de ${deg(s.hi)}, cuando en tus otras fechas rondan los ${deg(hi)}.`)); }
  } else if (k === 2) out.push(tr(`The wind in ${p.name} eases: gusts near ${wind(s.g)}, when your other dates are closer to ${wind(avg((x) => x.g))}.`, `El viento en ${p.name} afloja: ráfagas de ${wind(s.g)}, cuando en tus otras fechas rondan los ${wind(avg((x) => x.g))}.`));
  else out.push(tr(`Between your dates, these ${n} days have the clearest skies in ${p.name}.`, `Entre tus fechas, estos ${n} días tienen los cielos más despejados en ${p.name}.`));
  const mid = Date.parse(s.from + 'T12:00Z') + (n >> 1) * 864e5, set = sunTimes(mid, p.lat, p.lon).set, light = set ? tr(`light until ${clock(Math.round(set / 3e5) * 300, utc)}`, `luz hasta las ${clock(Math.round(set / 3e5) * 300, utc)}`) : '', m = new Date(mid).getUTCMonth();
  const facts = [warmth && tr(`afternoons near ${deg(s.hi)}`, `tardes de ${deg(s.hi)}`), tr(`nights near ${tempNum(s.lo)}°`, `noches de ${tempNum(s.lo)}°`).replace('-', '−'), light].filter(Boolean) as string[], last = facts.pop()!;
  out.push(`${cap(facts.join(', '))} ${tr('and', 'y')} ${last}: ${use(p, s.hi, m)}.`);
  const other = gain[k] < 0.006 ? null : all.filter((x) => Math.abs(x.i - s.i) >= n).reduce<Stretch | null>((a, b) => (a && a.score >= b.score ? a : b), null);
  if (other) {
    const lose = s.parts.map((v, i) => v - other.parts[i]), j = lose.reduce((q, g, i) => (g > lose[q] ? i : q), 0), hotter = other.hi > s.hi, but = s.score - other.score < 0.01 ? tr('almost as good', 'casi igual de buenos') : tr(['with more rain', hotter ? 'with more heat' : 'cooler', 'with more wind', 'with more cloud'], ['con más lluvia', hotter ? 'con más calor' : 'más frescos', 'con más viento', 'con más nubes'])[j];
    out.push(tr(`Second choice: ${dates(other.from, other.to)}, ${but}.`, `Segunda opción: ${dates(other.from, other.to)}, ${but}.`));
  }
  return out.join(' ');
}
