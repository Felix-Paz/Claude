/** Sun and moon, good to about a minute. After Meeus, low-precision forms. */
const R = Math.PI / 180, J2000 = 946728000000;
const days = (ms: number) => (ms - J2000) / 864e5;

function sunEq(d: number) {
  const g = R * (357.529 + 0.98560028 * d), q = 280.459 + 0.98564736 * d;
  const L = R * (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)), e = R * (23.439 - 3.6e-7 * d);
  return { ra: Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec: Math.asin(Math.sin(e) * Math.sin(L)), L };
}
function horizon(ms: number, lat: number, lon: number, ra: number, dec: number) {
  const gmst = (18.697374558 + 24.06570982441908 * days(ms)) * 15 * R, H = gmst + lon * R - ra, p = lat * R;
  const alt = Math.asin(Math.sin(p) * Math.sin(dec) + Math.cos(p) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(-Math.sin(H) * Math.cos(dec), Math.sin(dec) * Math.cos(p) - Math.cos(dec) * Math.sin(p) * Math.cos(H));
  return { alt: alt / R, az: ((az / R) % 360 + 360) % 360 };
}
/** Degrees above the horizon, and compass bearing. */
export function sun(ms: number, lat: number, lon: number) { const s = sunEq(days(ms)); return horizon(ms, lat, lon, s.ra, s.dec); }

/** Sunrise and sunset inside the 24 hours from `from`. Null when the sun does not cross the horizon. */
export function sunTimes(from: number, lat: number, lon: number): { rise: number | null; set: number | null } {
  let rise: number | null = null, set: number | null = null, a = sun(from, lat, lon).alt + 0.833;
  for (let m = 10; m <= 1440; m += 10) {
    const t = from + m * 6e4, b = sun(t, lat, lon).alt + 0.833;
    if (a <= 0 && b > 0 && rise == null) rise = t - (b / (b - a)) * 6e5;
    if (a > 0 && b <= 0 && set == null) set = t + (b / (a - b)) * 6e5;
    a = b;
  }
  return { rise, set };
}

export function moon(ms: number, lat: number, lon: number) {
  const d = days(ms), L = R * (218.316 + 13.176396 * d), M = R * (134.963 + 13.064993 * d), F = R * (93.272 + 13.22935 * d);
  const l = L + R * 6.289 * Math.sin(M), b = R * 5.128 * Math.sin(F), e = R * 23.439;
  const ra = Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l)), dec = Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l));
  const s = sunEq(d), age = (((l - s.L) / R) % 360 + 360) % 360;
  return { ...horizon(ms, lat, lon, ra, dec), age, lit: (1 - Math.cos(age * R)) / 2 };
}
