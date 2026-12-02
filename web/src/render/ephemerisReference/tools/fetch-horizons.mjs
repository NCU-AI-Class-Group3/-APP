// Fetches state vectors from NASA/JPL Horizons (public API) into a fixture. Sends only public body IDs and epochs.
// Usage (from web/): node src/render/ephemerisReference/tools/fetch-horizons.mjs
// Reference definition: GEOMETRIC position, ecliptic & mean equinox of J2000 (ICRF-aligned x axis), km, times in TDB.
// Primary center = Sun body center (500@10) = "heliocentric". Solar-system-barycenter-centered (500@0) is fetched only
// to quantify how much the choice of origin matters.
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const OUT_DIR = fileURLToPath(new URL('../fixtures/', import.meta.url));

// Primary targets are planetary SYSTEM BARYCENTERS (IDs 1-8; 3 = Earth-Moon barycenter), which is what the JPL elements describe.
// *_body entries (body centers 199...899, 399 = Earth body) are fetched only to quantify the barycenter/body-center difference.
const BODIES = { mercury: '1', venus: '2', emb: '3', mars: '4', jupiter: '5', saturn: '6', uranus: '7', neptune: '8', earth_body: '399', mercury_body: '199', venus_body: '299', mars_body: '499', jupiter_body: '599', saturn_body: '699', uranus_body: '799', neptune_body: '899' };
const EPOCHS_JD = [2415020.5, 2440000.5, 2451545.0, 2461375.5, 2469807.5, 2488068.5]; // 1900, 1968, J2000, 2026-12-01, 2050, 2100 (JD TDB)
const CENTERS = { sun: '500@10', ssb: '500@0' };
const out = {
  source: 'NASA/JPL Horizons API (DE441)', fetchedFrom: 'https://ssd.jpl.nasa.gov/api/horizons.api', fetchedAt: new Date().toISOString(),
  definition: 'geometric cartesian, ecliptic and mean equinox of J2000, km, TIME_TYPE=TDB', epochsJD: EPOCHS_JD, headers: {}, vectors: {}, vectorsSSB: {},
};
const grab = (txt, key) => (txt.split('\n').find((l) => l.startsWith(key)) || '').trim();

for (const [cname, ccode] of Object.entries(CENTERS)) {
  for (const [name, id] of Object.entries(BODIES)) {
    const q = new URLSearchParams({
      format: 'text', COMMAND: `'${id}'`, OBJ_DATA: "'NO'", MAKE_EPHEM: "'YES'", EPHEM_TYPE: "'VECTORS'", CENTER: `'${ccode}'`,
      TIME_TYPE: "'TDB'", TLIST: EPOCHS_JD.map((j) => `'${j}'`).join(' '), REF_PLANE: "'ECLIPTIC'", REF_SYSTEM: "'ICRF'",
      OUT_UNITS: "'KM-S'", VEC_TABLE: "'1'", CSV_FORMAT: "'YES'",
    });
    const txt = await (await fetch(`https://ssd.jpl.nasa.gov/api/horizons.api?${q}`)).text();
    const body = txt.split('$$SOE')[1]?.split('$$EOE')[0];
    if (!body) throw new Error(`no data for ${name}/${cname}: ${txt.slice(0, 300)}`);
    (cname === 'sun' ? out.vectors : out.vectorsSSB)[name] = body.trim().split('\n').map((l) => {
      const c = l.split(',').map((s) => s.trim());
      return { jd: +c[0], km: [+c[2], +c[3], +c[4]] };
    });
    out.headers[`${name}/${cname}`] = ['Target body name', 'Center body name', 'Output units', 'Output type', 'Reference frame', 'JDTDB'].map((k) => grab(txt, k)).filter(Boolean)
      .concat(txt.includes('Barycentric Dynamical Time') ? ['(time system text: Barycentric Dynamical Time)'] : []);
    console.log(name, cname, out.vectors[name]?.length);
  }
}
mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(OUT_DIR + 'horizons-heliocentric.json', JSON.stringify(out, null, 1));


