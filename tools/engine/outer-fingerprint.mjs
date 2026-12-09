// The large-scale model's own climate, without the regional layer or storms (docs/THREE-LAYER-DESIGN.md, gates 0-1):
// how often weather systems come, how fast they travel, how strong they get, cut-off lows, ascent, the jet and the
// low-level flow, over the band of latitudes the map sits in.
//
//   node tools/engine/outer-fingerprint.mjs <seed> <days> <out.json> [module=js/atmosphere/QuasiGeostrophicModel.js]
//   node tools/engine/outer-fingerprint.mjs --compare <a.json> <b.json>
//
// Reads the model only through fieldsAt (upperWind, lowerWind, midWind, midStreamfunction, surfaceStreamfunction,
// ascentCoolingKh, rainGkgH, surfaceThetaK), so a model with more layers is measured the same way.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const KT = 1.94384, G = 9.81, SPIN_UP_DAYS = 45, SAMPLE_HOURS = 6;

// Measures and how far b may be from a (share of a's value) before the comparison calls it a change.
const TOLERANCE = {
  z500SpreadM: 0.1, z500DeepestM: 0.12, groundSpreadHpa: 0.1, groundDeepestHpa: 0.12, closedUpperLowShare: 0.25, closedGroundLowShare: 0.2,
  troughsPerDay: 0.12, travelKmPerDay: 0.1, upperWindKt: 0.08, upperWindP90Kt: 0.08, midWindKt: 0.08, midWindP90Kt: 0.08,
  lowerWindKt: 0.1, lowerSoutherlyP90Kt: 0.12, ascentP90Kh: 0.15, ascentP99Kh: 0.15, rainMeanGkgH: 0.15, groundThetaSpreadK: 0.12,
  veerLowerUpperDeg: 0.15
};

if (process.argv[2] === '--compare') {
  const [a, b] = process.argv.slice(3).map(f => JSON.parse(fs.readFileSync(f, 'utf8')).measures);
  let changed = 0;
  console.log(`${'measure'.padEnd(24)}${'a'.padStart(10)}${'b'.padStart(10)}${'change'.padStart(9)}  tolerance`);
  for (const [key, tol] of Object.entries(TOLERANCE)) {
    if (!(key in a) || !(key in b)) continue;
    const share = a[key] === 0 ? (b[key] === 0 ? 0 : Infinity) : (b[key] - a[key]) / Math.abs(a[key]), out = Math.abs(share) > tol;
    if (out) changed++;
    console.log(`${key.padEnd(24)}${String(a[key]).padStart(10)}${String(b[key]).padStart(10)}${`${(share * 100).toFixed(1)}%`.padStart(9)}  ±${tol * 100}%${out ? '  CHANGED' : ''}`);
  }
  console.log(changed ? `${changed} measure(s) outside tolerance` : 'all measures within tolerance');
  process.exit(changed ? 1 : 0);
}

const [seedArg, daysArg, outPath, moduleArg] = process.argv.slice(2);
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const modulePath = path.resolve(root, moduleArg ?? 'js/atmosphere/QuasiGeostrophicModel.js');
const loaded = await import(pathToFileURL(modulePath).href), QuasiGeostrophicModel = loaded.ThreeLayerModel ?? loaded.QuasiGeostrophicModel;
const seed = Number(seedArg ?? 1), days = Number(daysArg ?? 120);
const model = new QuasiGeostrophicModel({ seed, ...JSON.parse(process.env.MODEL_OPTIONS ?? "{}") });   // (MODEL_OPTIONS: settings as JSON, e.g. {"secondRadiusKm": 20})
const { nx, ny } = model, f0 = model.params.f0, d = model.d;
const core = Math.floor(ny / 2), band = Array.from({ length: 9 }, (_, i) => core - 4 + i);
const started = Date.now();
model.advance(SPIN_UP_DAYS * 86400);

const sample = { z500: [], ground: [], upper: [], mid: [], lower: [], southerly: [], ascent: [], rain: [], theta: [], veer: [], veerLow: [], veerHigh: [] };
// clockwise turning (degrees) from wind a to wind b
const turning = (a, b) => -Math.atan2(a.u * b.v - a.v * b.u, a.u * b.u + a.v * b.v) * 180 / Math.PI;
let closedUpper = 0, closedGround = 0, samples = 0, troughCrossings = 0, troughDays = 0;
const travel = [];
let lastTroughs = null, lastV = null;
const midDisturbance = (i, j) => { const f = model.fieldsAt(i, j); return f.midStreamfunction; };
for (let t = 0; t < days * 24 / SAMPLE_HOURS; t++) {
  model.advance(SAMPLE_HOURS * 3600);
  samples++;
  // Fields over the band, each row about its own mean (the mean state's north-south fall taken out).
  const rows = band.map(j => { const r = []; for (let i = 0; i < nx; i++) r.push(model.fieldsAt(i, j)); return r; });
  for (const r of rows) {
    const zMean = r.reduce((s, f) => s + f.midStreamfunction, 0) / nx, gMean = r.reduce((s, f) => s + f.surfaceStreamfunction, 0) / nx, tMean = r.reduce((s, f) => s + f.surfaceThetaK, 0) / nx;
    for (const f of r) {
      sample.z500.push(f0 * (f.midStreamfunction - zMean) / G); sample.ground.push(1.2 * f0 * (f.surfaceStreamfunction - gMean) / 100);
      sample.upper.push(Math.hypot(f.upperWind.u, f.upperWind.v) * KT); sample.mid.push(Math.hypot(f.midWind.u, f.midWind.v) * KT);
      sample.lower.push(Math.hypot(f.lowerWind.u, f.lowerWind.v) * KT); sample.southerly.push(f.lowerWind.v * KT);
      sample.ascent.push(f.ascentCoolingKh); sample.rain.push(f.rainGkgH); sample.theta.push(f.surfaceThetaK - tMean);
      // turning with height where the low-level flow is southerly: 750 to 250 mb, and with three layers 850 to 600 mb
      // and 600 to 250 mb
      if (f.lowerWind.v > 5) sample.veer.push(turning(f.lowerWind, f.upperWind));
      if (f.bottomWind && f.bottomWind.v > 5) { sample.veerLow.push(turning(f.bottomWind, f.middleWind)); sample.veerHigh.push(turning(f.middleWind, f.upperWind)); }
    }
  }
  // Closed lows anywhere in the band: a local minimum at least so deep against a ring 480 km out.
  const closed = (value, depth) => {
    for (const j of band) for (let i = 0; i < nx; i++) {
      const v = value(i, j); let lowest = true;
      for (let dj = -2; dj <= 2 && lowest; dj++) for (let di = -2; di <= 2; di++) if ((di || dj) && value(i + di, j + dj) < v) { lowest = false; break; }
      if (!lowest) continue;
      let ring = 0; for (let a = 0; a < 16; a++) ring += value(i + Math.round(6 * Math.cos(a * Math.PI / 8)), j + Math.round(6 * Math.sin(a * Math.PI / 8))) / 16;
      if (ring - v >= depth) return true;
    }
    return false;
  };
  if (closed((i, j) => f0 * midDisturbance(i, j) / G, 20)) closedUpper++;
  if (closed((i, j) => 1.2 * f0 * model.fieldsAt(i, j).surfaceStreamfunction / 100, 2)) closedGround++;
  // Troughs on the core row: where the mid-level wind turns from northerly to southerly going east.
  const v = []; for (let i = 0; i < nx; i++) v.push(model.fieldsAt(i, core).midWind.v);
  const troughs = []; for (let i = 0; i < nx; i++) if (v[i] <= 0 && v[(i + 1) % nx] > 0) troughs.push(i + v[i] / (v[i] - v[(i + 1) % nx]));
  // passes over 8 fixed points: a southerly wind arriving where it was northerly
  if (lastV) for (let i = 0; i < nx; i += nx / 8) if (lastV[i] <= 0 && v[i] > 0) troughCrossings++;
  if (lastV) troughDays += SAMPLE_HOURS / 24 * 8;
  // travel: each trough's nearest one in the last sample to its west, within 900 km
  if (lastTroughs) for (const x of troughs) {
    let best = Infinity;
    for (const y of lastTroughs) { let dxCells = ((x - y) % nx + nx) % nx; if (dxCells > nx / 2) dxCells -= nx; if (dxCells >= -1 && dxCells * d / 1000 < 900 && Math.abs(dxCells) < Math.abs(best)) best = dxCells; }
    if (Number.isFinite(best)) travel.push(best * d / 1000 * 24 / SAMPLE_HOURS);
  }
  lastTroughs = troughs; lastV = v;
}

const q = (a, f) => { const s = Float64Array.from(a).sort(); return s[Math.min(s.length - 1, Math.floor(f * s.length))]; };
const mean = a => a.reduce((s, x) => s + x, 0) / a.length, spread = a => { const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / a.length); };
const r = (v, n = 2) => Math.round(v * 10 ** n) / 10 ** n;
const measures = {
  z500SpreadM: r(spread(sample.z500), 1), z500DeepestM: r(q(sample.z500, 0.005), 1), groundSpreadHpa: r(spread(sample.ground)), groundDeepestHpa: r(q(sample.ground, 0.005)),
  closedUpperLowShare: r(closedUpper / samples, 3), closedGroundLowShare: r(closedGround / samples, 3),
  troughsPerDay: r(troughCrossings / troughDays, 3), travelKmPerDay: r(q(travel, 0.5), 0),
  upperWindKt: r(mean(sample.upper), 1), upperWindP90Kt: r(q(sample.upper, 0.9), 1), midWindKt: r(mean(sample.mid), 1), midWindP90Kt: r(q(sample.mid, 0.9), 1),
  lowerWindKt: r(mean(sample.lower), 1), lowerSoutherlyP90Kt: r(q(sample.southerly, 0.9), 1),
  ascentP90Kh: r(q(sample.ascent, 0.9), 3), ascentP99Kh: r(q(sample.ascent, 0.99), 3), rainMeanGkgH: r(mean(sample.rain), 4), groundThetaSpreadK: r(spread(sample.theta)),
  veerLowerUpperDeg: r(q(sample.veer, 0.5), 1),
  ...(sample.veerLow.length ? { veerBottomMiddleDeg: r(q(sample.veerLow, 0.5), 1), veerMiddleUpperDeg: r(q(sample.veerHigh, 0.5), 1), veerBottomMiddleP90Deg: r(q(sample.veerLow, 0.9), 1) } : {})
};
fs.writeFileSync(outPath, JSON.stringify({ seed, days, module: path.relative(root, modulePath), minutes: r((Date.now() - started) / 60000, 1), measures }, null, 2));
console.log(JSON.stringify(measures));
