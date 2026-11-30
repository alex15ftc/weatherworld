// Soundings for the game's weather screen (roblox/Client/Modules/Products/SoundingView.luau): the same columns the
// website opens (the upper-air balloons, UpperAirRuntime.js; the short range model's points, ShortRangeRuntime.js),
// cleaned as the website cleans them (js/forecast/soundingClean.js) and cut to what the game draws: a Skew-T, a
// hodograph and the key numbers.
//
//   sounding.upper                      the balloon sites: id, name (the nearest bigger town), place in map miles;
//                                       the releases kept (newest first) and the next release hour
//   sounding.upper.<site>[.r<hour>]     a site's sounding of the newest release (or of release hour <hour>)
//   sounding.short.<init>.f<hour>.<x>.<y>  the short range run's sounding at map point (x, y) in whole map miles at
//                                       forecast hour <hour> (the nearest kept hour at or before it)
//
// A sounding product:
//   { kind: 'sounding', id, title, source, validHourUtc, initHourUtc?, forecastHour?,
//     levels: [[p mb, height m AGL, T C, Td C | null, wind dir deg, wind kt], ...] ground up,
//     tdTopP, parcel: [[p, T C], ...] (the mixed-layer parcel), muParcel,
//     key: { mlcape, mlcin, sbcape, mucape, lclM, lfcM, elM, srh01, srh03, shear01, shear03, shear06, stp, scp, vtp,
//            lapse03, lapse75, pwIn, freezingM },
//     motion: { right: [u, v], left: [u, v], mean: [u, v] } in kt, hazard, surface: { temperatureF, dewpointF },
//     wetBulb: [[p, Tw C]], lfcP, elP (the mixed-layer parcel's, for the CAPE and CIN shading), hodo: [[z m AGL, u, v kt]]
//     every 250 m to 12 km, parcels: { sb, ml, mu: [cape, cin, lcl m, LI, lfc m, el m] }, more: the website's table's rest }
import { cleanSounding, finite } from '../js/forecast/soundingClean.js';

export const SOUNDING_ID = /^sounding\.(upper)\.([A-Za-z0-9_-]+)(?:\.r(-?\d+(?:\.\d+)?))?$|^sounding\.(short)\.(-?\d+(?:\.\d+)?)\.f(\d+(?:\.\d+)?)\.(\d+)\.(\d+)$/;
export const isSoundingId = id => id !== 'sounding.upper' && SOUNDING_ID.test(id);

const r = (v, d = 0) => (finite(v) ? Number(Number(v).toFixed(d)) : null);
const uv = w => (w && finite(w.u) && finite(w.v) ? [r(w.u, 1), r(w.v, 1)] : null);

// A server sounding (soundingAnswer, or an upper-air release) as the game draws it.
export function gameSounding(raw, { id, title, source }) {
  if (!raw?.profile?.length) return null;
  const s = cleanSounding(raw), ground = s.profile[0]?.heightM ?? 0, p = s.params ?? {}, ml = p.parcels?.mixedLayer ?? {};
  const top = finite(s.tdTopP) ? s.tdTopP : -1;
  return {
    kind: 'sounding', id, title, source,
    validHourUtc: r(s.validHourUtc ?? s.hourUtc, 2), initHourUtc: r(s.initHourUtc, 2), forecastHour: r(s.forecastHour, 2),
    levels: s.profile.map(l => [r(l.p, 1), r(l.heightM - ground, 0), r(l.t, 1), l.p < top ? null : r(l.td, 1), r(l.dir, 0), r(l.spd, 0)]),
    tdTopP: r(s.tdTopP, 1),
    parcel: (s.parcel ?? []).map(l => [r(l.p, 1), r(l.t, 1)]),
    muParcel: (s.muParcel ?? []).map(l => [r(l.p, 1), r(l.t, 1)]),
    key: {
      mlcape: r(ml.cape ?? p.mlcape), mlcin: r(ml.cin ?? p.mlcin), sbcape: r(p.sbcape), mucape: r(p.mucape),
      lclM: r(ml.lclAglM ?? p.lclAglM), lfcM: r(ml.lfcAglM), elM: r(ml.elAglM),
      srh01: r(p.srh01), srh03: r(p.srh03), shear01: r(p.shear01), shear03: r(p.shear03), shear06: r(p.shear06),
      stp: r(p.stp, 1), scp: r(p.scp, 1), vtp: r(p.vtp, 1),
      lapse03: r(p.lapseRate03km, 1), lapse75: r(p.lapseRate700500, 1), pwIn: r(p.precipWater, 2),
      freezingM: finite(p.freezingM) ? r(p.freezingM - ground) : null
    },
    // the website's extras (js/sounding.js drawSounding / drawHodograph, soundingPanel soundingTables)
    wetBulb: s.profile.filter(l => !(l.p < (s.tdTopP ?? 0))).map(l => [r(l.p, 1), r(Math.min(l.t, Math.max(l.td, wetBulbApprox(l.t, l.rh))), 1)]),
    lfcP: r(pressureAtHeight(s.profile, p.lfcM), 1), elP: r(pressureAtHeight(s.profile, p.elM), 1),
    hodo: hodographPoints(s.profile),
    parcels: Object.fromEntries([['sb', p.parcels?.surface], ['ml', p.parcels?.mixedLayer], ['mu', p.parcels?.mostUnstable]].map(([k, q]) => [k, q ? [r(q.cape), r(q.cin), r(q.lclAglM), r(q.liftedIndex, 1), r(q.lfcAglM), r(q.elAglM)] : null])),
    more: {
      shear08: r(s.display?.shear08), srw46: r(s.display?.srw46), criticalAngle: r(p.criticalAngle), cape03: r(p.cape03 ?? s.display?.cape03), dcape: r(p.dcape),
      lapse36: r(s.display?.lapse36, 1), wetBulbZeroM: r(s.display?.wetBulbZeroAglM), ship: r(s.display?.ship, 1), windDamage: r(s.display?.windDamage, 1)
    },
    // (the storm motions the website shows: the engine's own when the sounding carries them, soundingPanel soundingTables)
    motion: { right: uv(s.engineMotion?.right ?? p.stormMotion?.right), left: uv(s.engineMotion?.left ?? p.stormMotion?.left), mean: uv(s.engineMotion?.ordinary ?? p.meanWind) },
    hazard: s.display?.hazardType ?? 'NONE',
    surface: s.context?.surface ? { temperatureF: r(s.context.surface.temperatureF, 0), dewpointF: r(s.context.surface.dewpointF, 0) } : null
  };
}

// js/sounding.js's own helpers (not exported there): the wet-bulb estimate the website draws, the pressure at a height
// (MSL), and the wind every 250 m above the ground to 12 km (kt) for the hodograph.
function wetBulbApprox(t, rh) { return t * Math.atan(0.151977 * Math.sqrt(rh + 8.313659)) + Math.atan(t + rh) - Math.atan(rh - 1.676331) + 0.00391838 * Math.pow(rh, 1.5) * Math.atan(0.023101 * rh) - 4.686035; }
function pressureAtHeight(rows, z) {
  if (!finite(z)) return null;
  for (let i = 0; i < rows.length - 1; i++) { const a = rows[i], b = rows[i + 1]; if (z >= a.heightM && z <= b.heightM) { const f = (z - a.heightM) / (b.heightM - a.heightM); return Math.exp(Math.log(a.p) + (Math.log(b.p) - Math.log(a.p)) * f); } }
  return null;
}
function hodographPoints(rows) {
  if (!rows.length || !rows.every(l => finite(l.u) && finite(l.v))) return [];
  const ground = rows[0].heightM, top = Math.min(12000, rows.at(-1).heightM - ground), out = [];
  for (let z = 0; z <= top + 1; z += 250) {
    const target = ground + z;
    let u = rows.at(-1).u, v = rows.at(-1).v;
    for (let i = 0; i < rows.length - 1; i++) { const a = rows[i], b = rows[i + 1]; if (target >= a.heightM && target <= b.heightM) { const f = (target - a.heightM) / (b.heightM - a.heightM); u = a.u + (b.u - a.u) * f; v = a.v + (b.v - a.v) * f; break; } }
    out.push([z, r(u, 1), r(v, 1)]);
  }
  return out;
}

// The nearest bigger town's name for a site (the mesoanalysis page's siteName): towns in map miles.
export function siteName(site, towns, kmPerMapMile) {
  let best = null, bestD = Infinity;
  for (const t of towns ?? []) {
    const d = Math.hypot(t.x * kmPerMapMile - site.xKm, t.y * kmPerMapMile - site.yKm) - Math.log10(Math.max(10, t.population ?? 10)) * 6;
    if (d < bestD) { best = t; bestD = d; }
  }
  return best?.name ?? site.id;
}

// upperAir: UpperAirRuntime; shortRange: ShortRangeRuntime (or null); grid(): { cellKm, rows, columns } of the world
// the soundings are cut from; towns(): the map's towns (map miles); mapMiles: the game map's size.
export class GameSoundings {
  constructor({ upperAir = null, shortRange = null, grid, towns = () => [], mapMiles = 500 }) {
    this.upperAir = upperAir; this.shortRange = shortRange; this.grid = grid; this.towns = towns; this.mapMiles = mapMiles;
    this.kept = new Map(); // id -> body (soundings of a release or a run's hour never change)
  }
  kmPerMapMile() { const g = this.grid(); return g ? g.columns * g.cellKm / this.mapMiles : 1.609344; }

  // The upper-air index's source: changes when a release is taken.
  indexSource() { return this.upperAir?.releases?.at(-1)?.hourUtc ?? ''; }
  index() {
    if (!this.upperAir) return { sites: [], releases: [] };
    const s = this.upperAir.summary(), k = this.kmPerMapMile(), towns = this.towns();
    return {
      sites: s.sites.map(site => ({ id: site.id, name: siteName(site, towns, k), x: r(site.xKm / k, 1), y: r(site.yKm / k, 1) })),
      releases: s.releases.map(rel => rel.hourUtc), nextReleaseHourUtc: s.nextReleaseHourUtc
    };
  }

  keep(id, build) {
    if (this.kept.has(id)) return this.kept.get(id);
    const body = build();
    if (!body) return null;
    this.kept.set(id, body);
    while (this.kept.size > 120) this.kept.delete(this.kept.keys().next().value);
    return body;
  }

  // The product's body, or null.
  product(id) {
    const m = SOUNDING_ID.exec(id);
    if (!m) return null;
    if (m[1] === 'upper') {
      if (!this.upperAir) return null;
      const site = m[2], newest = this.upperAir.releases.at(-1)?.hourUtc, hour = m[3] !== undefined ? Number(m[3]) : newest;
      if (hour === undefined) return null;
      const name = this.index().sites.find(s => s.id === site)?.name ?? site;
      // (the newest's id carries its hour, so a new release is a new product)
      return this.keep(`sounding.upper.${site}.r${hour}`, () => { const raw = this.upperAir.sounding(site, hour); return raw && gameSounding({ ...raw, validHourUtc: raw.validHourUtc ?? hour }, { id, title: `${name} weather balloon`, source: 'upper air' }); });
    }
    if (!this.shortRange) return null;
    const init = m[5], hour = Number(m[6]), x = Number(m[7]), y = Number(m[8]), g = this.grid();
    if (!g || x > this.mapMiles || y > this.mapMiles) return null;
    const k = this.kmPerMapMile(), row = Math.min(g.rows - 1, Math.floor(y * k / g.cellKm)), column = Math.min(g.columns - 1, Math.floor(x * k / g.cellKm));
    const run = this.shortRange.run(init);
    if (!run || !(hour <= (run.partial ? run.readyHours ?? -1 : run.hours))) return null;
    return this.keep(`sounding.short.${init}.f${hour}.${row}.${column}`, () => gameSounding(this.shortRange.sounding(init, hour, row, column), { id, title: `${x} mi east, ${y} mi south`, source: 'short range model' }));
  }
}
