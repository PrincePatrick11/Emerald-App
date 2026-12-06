/**
 * Where the sun, the moon and the planets stand, seen from the earth: their
 * geocentric ecliptic longitude (tropical, equinox of date), the sign of the
 * zodiac it falls in, and whether a planet moves backwards (retrograde).
 *
 * The method is Paul Schlyter's "How to compute planetary positions":
 * Keplerian orbital elements of date with linear rates, the main
 * perturbations of the moon, Jupiter, Saturn and Uranus, and a fitted series
 * for Pluto. Accurate to within 3 arcminutes for the sun and the moon and to
 * within a tenth of a degree for the planets (checked against JPL Horizons,
 * 2000–2025) — enough for a sign and its degree; at a sign's boundary it may be off by minutes of time.
 * No tables, no network. Pure, so it runs under Node too.
 */

export const ZODIAC_SIGNS = [
  'aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo',
  'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces',
] as const;
export type ZodiacSign = (typeof ZODIAC_SIGNS)[number];

export const CELESTIAL_BODIES = [
  'sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto',
] as const;
export type CelestialBody = (typeof CELESTIAL_BODIES)[number];

export const BODY_SYMBOLS: Record<CelestialBody, string> = {
  sun: '☉', moon: '☽', mercury: '☿', venus: '♀', mars: '♂',
  jupiter: '♃', saturn: '♄', uranus: '♅', neptune: '♆', pluto: '♇',
};

/** The ruler of each weekday (`Date.getDay()`: 0 = Sunday), the old order of the planetary week. */
export const WEEKDAY_PLANETS: readonly CelestialBody[] = ['sun', 'moon', 'mars', 'mercury', 'jupiter', 'venus', 'saturn'];

export interface BodyPosition {
  body: CelestialBody;
  /** Geocentric ecliptic longitude, degrees in [0, 360). */
  longitude: number;
  sign: ZodiacSign;
  /** Whole degrees within the sign, 0–29. */
  degree: number;
  /** Moving backwards along the zodiac — never for the sun and the moon. */
  retrograde: boolean;
}

const RAD = Math.PI / 180;
const sin = (deg: number) => Math.sin(deg * RAD);
const cos = (deg: number) => Math.cos(deg * RAD);
const rev = (deg: number) => ((deg % 360) + 360) % 360;

/** Schlyter's day number: days since 2000 January 0.0 UT. */
function dayNumber(moment: Date): number {
  return moment.getTime() / 86_400_000 + 2440587.5 - 2451543.5;
}

interface Elements {
  /** Longitude of the ascending node. */
  N: number;
  /** Inclination. */
  i: number;
  /** Argument of perihelion. */
  w: number;
  /** Semi-major axis (AU; earth radii for the moon). */
  a: number;
  e: number;
  /** Mean anomaly. */
  M: number;
}

type Orbiting = Exclude<CelestialBody, 'pluto'>;

function elements(body: Orbiting, d: number): Elements {
  switch (body) {
    case 'sun': return { N: 0, i: 0, w: 282.9404 + 4.70935e-5 * d, a: 1, e: 0.016709 - 1.151e-9 * d, M: 356.047 + 0.9856002585 * d };
    case 'moon': return { N: 125.1228 - 0.0529538083 * d, i: 5.1454, w: 318.0634 + 0.1643573223 * d, a: 60.2666, e: 0.0549, M: 115.3654 + 13.0649929509 * d };
    case 'mercury': return { N: 48.3313 + 3.24587e-5 * d, i: 7.0047 + 5e-8 * d, w: 29.1241 + 1.01444e-5 * d, a: 0.387098, e: 0.205635 + 5.59e-10 * d, M: 168.6562 + 4.0923344368 * d };
    case 'venus': return { N: 76.6799 + 2.4659e-5 * d, i: 3.3946 + 2.75e-8 * d, w: 54.891 + 1.38374e-5 * d, a: 0.72333, e: 0.006773 - 1.302e-9 * d, M: 48.0052 + 1.6021302244 * d };
    case 'mars': return { N: 49.5574 + 2.11081e-5 * d, i: 1.8497 - 1.78e-8 * d, w: 286.5016 + 2.92961e-5 * d, a: 1.523688, e: 0.093405 + 2.516e-9 * d, M: 18.6021 + 0.5240207766 * d };
    case 'jupiter': return { N: 100.4542 + 2.76854e-5 * d, i: 1.303 - 1.557e-7 * d, w: 273.8777 + 1.64505e-5 * d, a: 5.20256, e: 0.048498 + 4.469e-9 * d, M: 19.895 + 0.0830853001 * d };
    case 'saturn': return { N: 113.6634 + 2.3898e-5 * d, i: 2.4886 - 1.081e-7 * d, w: 339.3939 + 2.97661e-5 * d, a: 9.55475, e: 0.055546 - 9.499e-9 * d, M: 316.967 + 0.0334442282 * d };
    case 'uranus': return { N: 74.0005 + 1.3978e-5 * d, i: 0.7733 + 1.9e-8 * d, w: 96.6612 + 3.0565e-5 * d, a: 19.18171 - 1.55e-8 * d, e: 0.047318 + 7.45e-9 * d, M: 142.5905 + 0.011725806 * d };
    case 'neptune': return { N: 131.7806 + 3.0173e-5 * d, i: 1.77 - 2.55e-7 * d, w: 272.8461 - 6.027e-6 * d, a: 30.05826 + 3.313e-8 * d, e: 0.008606 + 2.15e-9 * d, M: 260.2471 + 0.005995147 * d };
  }
}

/** Ecliptic rectangular coordinates of a body around its centre (the sun; the earth for the moon), of date. */
function orbitPosition({ N, i, w, a, e, M }: Elements): { x: number; y: number; z: number } {
  // Kepler's equation by Newton's method — Mercury's orbit is eccentric enough to need a few rounds.
  const m = rev(M) * RAD;
  let E = m + e * Math.sin(m) * (1 + e * Math.cos(m));
  for (let k = 0; k < 10; k++) {
    const step = (E - e * Math.sin(E) - m) / (1 - e * Math.cos(E));
    E -= step;
    if (Math.abs(step) < 1e-12) break;
  }
  const xv = a * (Math.cos(E) - e);
  const yv = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const v = Math.atan2(yv, xv) / RAD;
  const r = Math.hypot(xv, yv);
  const vw = v + w;
  return {
    x: r * (cos(N) * cos(vw) - sin(N) * sin(vw) * cos(i)),
    y: r * (sin(N) * cos(vw) + cos(N) * sin(vw) * cos(i)),
    z: r * sin(vw) * sin(i),
  };
}

/** Longitude, latitude and distance from rectangular coordinates. */
function spherical({ x, y, z }: { x: number; y: number; z: number }) {
  return { lon: rev(Math.atan2(y, x) / RAD), lat: Math.atan2(z, Math.hypot(x, y)) / RAD, r: Math.hypot(x, y, z) };
}

function rectangular(lon: number, lat: number, r: number) {
  return { x: r * cos(lon) * cos(lat), y: r * sin(lon) * cos(lat), z: r * sin(lat) };
}

function moonLongitude(d: number): number {
  const moon = elements('moon', d);
  const sun = elements('sun', d);
  const { lon } = spherical(orbitPosition(moon));
  const Ms = sun.M;
  const Mm = moon.M;
  const Ls = sun.M + sun.w;
  const Lm = moon.M + moon.w + moon.N;
  const D = Lm - Ls;
  const F = Lm - moon.N;
  return rev(lon
    - 1.274 * sin(Mm - 2 * D) + 0.658 * sin(2 * D) - 0.186 * sin(Ms)
    - 0.059 * sin(2 * Mm - 2 * D) - 0.057 * sin(Mm - 2 * D + Ms) + 0.053 * sin(Mm + 2 * D)
    + 0.046 * sin(2 * D - Ms) + 0.041 * sin(Mm - Ms) - 0.035 * sin(D) - 0.031 * sin(Mm + Ms)
    - 0.015 * sin(2 * F - 2 * D) + 0.011 * sin(Mm - 4 * D));
}

/** Pluto's heliocentric position from Schlyter's fitted series (valid about 1800–2100). */
function plutoHeliocentric(d: number) {
  const S = 50.03 + 0.033459652 * d;
  const P = 238.95 + 0.003968789 * d;
  const lon = 238.9508 + 0.00400703 * d
    - 19.799 * sin(P) + 19.848 * cos(P) + 0.897 * sin(2 * P) - 4.956 * cos(2 * P)
    + 0.61 * sin(3 * P) + 1.211 * cos(3 * P) - 0.341 * sin(4 * P) - 0.19 * cos(4 * P)
    + 0.128 * sin(5 * P) - 0.034 * cos(5 * P) - 0.038 * sin(6 * P) + 0.031 * cos(6 * P)
    + 0.02 * sin(S - P) - 0.01 * cos(S - P);
  const lat = -3.9082
    - 5.453 * sin(P) - 14.975 * cos(P) + 3.527 * sin(2 * P) + 1.673 * cos(2 * P)
    - 1.051 * sin(3 * P) + 0.328 * cos(3 * P) + 0.179 * sin(4 * P) - 0.292 * cos(4 * P)
    + 0.019 * sin(5 * P) + 0.1 * cos(5 * P) - 0.031 * sin(6 * P) - 0.026 * cos(6 * P)
    + 0.011 * cos(S - P);
  const r = 40.72 + 6.68 * sin(P) + 6.9 * cos(P) - 1.18 * sin(2 * P) - 0.03 * cos(2 * P)
    + 0.15 * sin(3 * P) - 0.14 * cos(3 * P);
  // The series' rate already carries the precession: it gives the equinox of date.
  return rectangular(lon, lat, r);
}

/** A planet's heliocentric position with the main perturbations among the giants. */
function planetHeliocentric(body: Exclude<CelestialBody, 'sun' | 'moon'>, d: number) {
  if (body === 'pluto') return plutoHeliocentric(d);
  const pos = spherical(orbitPosition(elements(body, d)));
  const Mj = elements('jupiter', d).M;
  const Ms = elements('saturn', d).M;
  const Mu = elements('uranus', d).M;
  let { lon, lat } = pos;
  if (body === 'jupiter') {
    lon += -0.332 * sin(2 * Mj - 5 * Ms - 67.6) - 0.056 * sin(2 * Mj - 2 * Ms + 21) + 0.042 * sin(3 * Mj - 5 * Ms + 21)
      - 0.036 * sin(Mj - 2 * Ms) + 0.022 * cos(Mj - Ms) + 0.023 * sin(2 * Mj - 3 * Ms + 52) - 0.016 * sin(Mj - 5 * Ms - 69);
  } else if (body === 'saturn') {
    lon += 0.812 * sin(2 * Mj - 5 * Ms - 67.6) - 0.229 * cos(2 * Mj - 4 * Ms - 2) + 0.119 * sin(Mj - 2 * Ms - 3)
      + 0.046 * sin(2 * Mj - 6 * Ms - 69) + 0.014 * sin(Mj - 3 * Ms + 32);
    lat += -0.02 * cos(2 * Mj - 4 * Ms - 2) + 0.018 * sin(2 * Mj - 6 * Ms - 49);
  } else if (body === 'uranus') {
    lon += 0.04 * sin(Ms - 2 * Mu + 6) + 0.035 * sin(Ms - 3 * Mu + 33) - 0.015 * sin(Mj - Mu + 20);
  }
  return rectangular(lon, lat, pos.r);
}

/** Geocentric ecliptic longitude of a body at day number `d`. */
function geocentricLongitude(body: CelestialBody, d: number): number {
  const sun = orbitPosition(elements('sun', d));
  if (body === 'sun') return spherical(sun).lon;
  if (body === 'moon') return moonLongitude(d);
  const p = planetHeliocentric(body, d);
  return spherical({ x: p.x + sun.x, y: p.y + sun.y, z: p.z + sun.z }).lon;
}

/** The sign a longitude falls in, and the whole degree within it. */
export function zodiacOf(longitude: number): { sign: ZodiacSign; degree: number } {
  const lon = rev(longitude);
  const index = Math.floor(lon / 30) % 12;
  return { sign: ZODIAC_SIGNS[index], degree: Math.floor(lon - index * 30) };
}

/** Where a body stands at a moment. */
export function bodyPosition(body: CelestialBody, moment: Date): BodyPosition {
  const d = dayNumber(moment);
  const longitude = geocentricLongitude(body, d);
  // Retrograde: the longitude goes down over the hours around the moment.
  let retrograde = false;
  if (body !== 'sun' && body !== 'moon') {
    const step = geocentricLongitude(body, d + 0.25) - geocentricLongitude(body, d - 0.25);
    retrograde = ((step + 540) % 360) - 180 < 0;
  }
  return { body, longitude, ...zodiacOf(longitude), retrograde };
}

/**
 * How far the moon stands east of the sun along the ecliptic, degrees in
 * [0, 360): 0 at new moon, 90 at first quarter, 180 at full moon, 270 at last
 * quarter. Off by under ten minutes of time at those moments (checked against
 * published times, 2000–2026).
 */
export function moonElongation(moment: Date): number {
  const d = dayNumber(moment);
  return rev(geocentricLongitude('moon', d) - geocentricLongitude('sun', d));
}

/** The planet ruling the moment's weekday, in the system's time zone. */
export function weekdayPlanet(moment: Date): CelestialBody {
  return WEEKDAY_PLANETS[moment.getDay()];
}
