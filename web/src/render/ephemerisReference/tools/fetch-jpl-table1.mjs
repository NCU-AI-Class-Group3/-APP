// Downloads NASA/JPL "Approximate Positions of the Planets" and extracts Table 1 (1800-2050) into ../data/jplTable1.json (path relative to this script).
// Only the official page text is used; nothing is typed in by hand. Run from the project root.
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const OUT_DIR = fileURLToPath(new URL('../data/', import.meta.url));
import { createHash } from 'node:crypto';

const URL_ = 'https://ssd.jpl.nasa.gov/planets/approx_pos.html';
const html = await (await fetch(URL_)).text();
const text = html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
const start = text.indexOf('Table 1 Keplerian'), end = text.indexOf('Table 2a', start);
if (start < 0 || end < 0) throw new Error('Table 1 not found in page');
const t1 = text.slice(start, end);
const NAMES = [['Mercury', 'mercury'], ['Venus', 'venus'], ['EM Bary', 'earth'], ['Mars', 'mars'], ['Jupiter', 'jupiter'], ['Saturn', 'saturn'], ['Uranus', 'uranus'], ['Neptune', 'neptune']];
const num = '(-?\\d+\\.\\d+)';
const elements = {}, rates = {};
for (const [label, id] of NAMES) {
  const m = new RegExp(`${label} ${Array(12).fill(num).join(' ')}`).exec(t1);
  if (!m) throw new Error(`row not found: ${label}`);
  const v = m.slice(1).map(Number);
  const keys = ['a', 'e', 'I', 'L', 'varpi', 'node'];
  elements[id] = Object.fromEntries(keys.map((k, i) => [k, v[i]]));
  rates[id] = Object.fromEntries(keys.map((k, i) => [k, v[6 + i]]));
}
const acc = text.slice(text.indexOf('Accuracy The table below'), text.indexOf('Formulae for using'));
// Nominal errors 1800-2050 (first three numbers of each row): lon [arcsec], lat [arcsec], distance [1000 km]
const accTail = acc.slice(acc.indexOf('(1000 km)', acc.indexOf('(1000 km)') + 1) + 9);
const nominal = {};
for (const [label, id] of NAMES) {
  const m = new RegExp(`${label}(?: &dagger;)? (\\d+) (\\d+) (\\d+)`).exec(accTail);
  if (!m) throw new Error(`accuracy row not found: ${label}`);
  nominal[id] = { lonArcsec: +m[1], latArcsec: +m[2], distKm: +m[3] * 1000 };
}
mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(OUT_DIR + 'jplTable1.json', JSON.stringify({
  _source: URL_, _table: 'Table 1', _retrievedAt: new Date().toISOString(), _pageSha256: createHash('sha256').update(html).digest('hex'),
  _validity: '1800 AD - 2050 AD', _frame: 'mean ecliptic and equinox of J2000',
  _units: 'a [au], e [dimensionless], I/L/varpi/node [deg]; rates per Julian century (36525 d) from J2000.0; page labels e column "rad" but e is the plain eccentricity (formula uses e* = 180/pi * e only when solving Kepler in degrees)',
  _time: 'T = (JDTDB - 2451545.0)/36525 (page: T_eph equivalent to post-2006 IAU TDB)',
  _earthRow: 'EM Bary = Earth/Moon barycenter (row key "earth" here is the barycenter, not the Earth body)',
  _nominalErrors1800_2050_note: 'JPL-stated nominal errors of this approximation (not our measurement): heliocentric longitude, latitude, distance',
  nominalErrors1800_2050: nominal,
  elements, rates,
}, null, 1));
console.log('ok', Object.keys(elements).join(','));

