import { useEffect, useRef, useState } from 'preact/hooks';
import { still } from './store';
import { cls } from './shared';

/** True from the first moment a good part of the element is on screen. What it draws can wait for that, and then play once. */
export function useSeen<T extends HTMLElement>(): [preact.RefObject<T | null>, boolean] {
  const r = useRef<T>(null), [seen, set] = useState(still.value || !('IntersectionObserver' in window));
  useEffect(() => { if (seen) return; const o = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { set(true); o.disconnect(); } }, { rootMargin: '0px 0px -14% 0px', threshold: 0.12 }); o.observe(r.current!); return () => o.disconnect(); }, []);
  return [r, seen];
}
/** One subject, one box. */
export function Panel({ title, side, class: c, children }: { title?: string; side?: preact.ComponentChildren; class?: string; children: preact.ComponentChildren }) {
  const [ref, seen] = useSeen<HTMLElement>();
  return <section ref={ref} class={cls('panel', c, seen && 'seen')}>{title && <header><h2>{title}</h2>{side}</header>}{children}</section>;
}
/** Opens and closes at its own height. What is inside only exists while some of it shows. */
export function Fold({ open, children }: { open: boolean; children: () => preact.ComponentChildren }) {
  const [keep, set] = useState(open);
  useEffect(() => { if (open) { set(true); return; } const t = setTimeout(() => set(false), still.value ? 0 : 360); return () => clearTimeout(t); }, [open]);
  return <div class={cls('fold', open && 'on')}><div>{(open || keep) && children()}</div></div>;
}
