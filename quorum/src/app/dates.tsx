import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { cap, dateWord, month, tr, weekday } from '../engine/words';
import { planned, trip } from './store';
import { Sheet, putAway } from './sheets';
import { cls } from './shared';

const DAY = 864e5, ms = (d: string) => Date.parse(d + 'T12:00Z'), plus = (d: string, n: number) => new Date(ms(d) + n * DAY).toISOString().slice(0, 10), between = (a: string, b: string) => Math.round((ms(b) - ms(a)) / DAY), column = (d: string) => (new Date(ms(d)).getUTCDay() + 6) % 7; // Monday comes first

/** When someone is free, in one calendar: touch the first day, then the last, and everything between lights up. */
export function Dates() {
  const [{ first, last, ...was }] = useState(() => { const p = planned.value!; return { first: p.days[0].date, last: p.days.at(-1)!.date, from: p.days[p.a].date, to: p.days[p.b].date }; });
  const [from, setFrom] = useState(was.from), [to, setTo] = useState<string | null>(was.to), [over, setOver] = useState<string | null>(null), [cur, setCur] = useState(was.from), [fresh, setFresh] = useState(false), box = useRef<HTMLDivElement>(null), end = to ?? (over && over > from ? over : null);
  const months: string[] = []; for (let m = first.slice(0, 7); m <= last.slice(0, 7); m = plus(m + '-28', 6).slice(0, 7)) months.push(m);
  const pick = (d: string) => { setCur(d); setOver(null); if (to || d < from) { setFrom(d); setTo(null); setFresh(true); } else if (d > from) { setTo(d); trip.value = { ...trip.value, from, to: d }; } };
  const at = (d: string) => box.current!.querySelector<HTMLElement>(`[data-d="${d}"]`);
  useLayoutEffect(() => { const m = at(was.from)!.closest('section')!, page = box.current!.parentElement!; if (m !== box.current!.firstElementChild) page.scrollTop = m.offsetTop - box.current!.offsetTop; }, []);
  const key = (e: KeyboardEvent) => { const n = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 7, ArrowUp: -7, PageDown: 28, PageUp: -28 }[e.key]; if (!n) return; e.preventDefault(); const to = plus(cur, n), d = to < first ? first : to > last ? last : to; setCur(d); at(d)!.focus(); };
  return (
    <Sheet title={tr('When are you free?', '¿Cuándo podés ir?')}>
      <div class="cal-top"><p aria-live="polite"><b>{dateWord(from, true)} {tr('to', 'al')} {to ? dateWord(to, true) : '…'}</b><span>{to ? (fresh ? tr(`${between(from, to) + 1} days to choose from`, `${between(from, to) + 1} días para elegir`) : tr('Touch your first free day, then the last', 'Tocá tu primer día libre y después el último')) : tr('Now touch the last day', 'Ahora tocá el último día')}</span></p>
        <div class="wd" aria-hidden>{tr(['M', 'T', 'W', 'T', 'F', 'S', 'S'], ['L', 'M', 'M', 'J', 'V', 'S', 'D']).map((x, i) => <i key={i}>{x}</i>)}</div></div>
      <div class={cls('book', !to && 'half')} ref={box} onKeyDown={key} onPointerLeave={() => setOver(null)}>
        {months.map((m) => { const d1 = m + '-01', dn = plus(plus(m + '-28', 6).slice(0, 7) + '-01', -1), a = d1 < first ? plus(first, -Math.min(column(first), between(d1, first))) : d1, n = between(a, dn > last ? last : dn) + 1; return (
          <section key={m} aria-label={cap(month(d1))}><h2>{cap(month(d1))}</h2><div class="grid7">{Array.from({ length: n }, (_, i) => { const d = plus(a, i), k = column(d), off = d < first, isA = d === from, isB = d === end, inside = !!end && d >= from && d <= end; return (
            <button key={d} type="button" data-d={d} disabled={off || (!!to && d === last)} tabIndex={d === cur ? 0 : -1} aria-pressed={isA || (!!to && d >= from && d <= to)} aria-label={`${cap(weekday(d))} ${dateWord(d)}`} style={{ gridColumn: i ? undefined : k + 1, '--i': inside ? Math.min(70, between(from, d)) : 0 }}
              class={cls(inside && 'in', isA && 'a', isB && 'b', (k === 0 || i === 0) && 'l', (k === 6 || i === n - 1) && 'r')} onClick={() => pick(d)} onPointerEnter={(e) => e.pointerType === 'mouse' && !to && setOver(d)}><span>{+d.slice(8)}</span></button>); })}</div></section>
        ); })}
      </div>
      <div class={cls('cal-end', !to && 'off')}><button type="button" class="pill" disabled={!to} onClick={() => putAway()}>{tr('Find the best days', 'Buscar los mejores días')}</button></div>
    </Sheet>
  );
}
