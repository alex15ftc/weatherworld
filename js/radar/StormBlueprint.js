// What a supercell looks like on radar, from the CM1 cloud model (2026-12-13, the owner's choice; AGENTS.md, "The radar's
// CM1 supercells"). Eight CM1 500 m supercell runs (js/radar/supercell-blueprint.json, from radarwork's ensemble blueprint:
// tools/cm1/blueprint-to-json.mjs) are kept as a mean and six patterns on a storm-centred grid of 32 x 32 cells of 1.5 km,
// with each run's pattern strengths for every minute 40-130 of its life. A storm's map is the patterns at the strengths of
// the runs whose environment is nearest its own (0-6 km shear, 0-1 km helicity, low-level moisture), at the CM1 minute its
// age gives. The engine decides the storm (where it is, how old, how strong and rotating, its environment); this only
// shapes the echo the radar sees of it, and nothing here feeds back into the storm. Every input is the storm's own state,
// so every server draws the same picture. A port of radarwork's ReplicatedStorage.Radar.Blueprint.
//
// Map coordinates are km in the storm's frame, centred on its low-level mesocyclone: s ahead, r to the right. The ahead
// axis keeps CM1's own angle to the 0-6 km shear (radarwork's CM1Frame "shear"): in CM1 each right-mover ran 5-19 degrees
// right of the shear, and laying the map along the storm's motion instead would turn the whole storm where the motion
// differs from CM1's. A left-mover is the mirror image.
import fs from 'node:fs';
import { STORM_PROPENSITY } from '../storms/environmentSampling.js';

const D = JSON.parse(fs.readFileSync(new URL('./supercell-blueprint.json', import.meta.url), 'utf8'));
const N = D.N, CELL = D.CellKm, NC = N * N, NF = D.Fields.length, NM = D.NModes;
const HALF = (N - 1) * CELL / 2;                       // the first cell's centre sits at -HALF
const KT = 0.514444;
// Eddies (2026-12-13, radarwork's PrecipGrid EddyKt / EddyScale, "turbulent eddies near storms that tear echo edges into
// lobes"): the 1.5 km maps, read smoothly, give a storm rings of even width; read each point up to about 3 km off where
// it is, by a pattern of 2-12 km features ([km, km of shift]) that is the storm's own (its id) and turns over every
// evolveMin of its life, the edges come out lobed and the cores uneven. Display only, like the maps.
const EDDIES = { evolveMin: 25, octaves: [[14, 2.4], [6, 1.4], [2.5, 0.6]] };
function seedOf(id) { let h = 2166136261; const t = String(id ?? ''); for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); return (h >>> 0) % 100000; }
function hashInt(a, b, c, d) { let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(c, 2147483647) ^ Math.imul(d, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
// value noise in -1..1, smooth in x, y, t
function noise3(seed, x, y, t) {
  const x0 = Math.floor(x), y0 = Math.floor(y), t0 = Math.floor(t), fx = x - x0, fy = y - y0, ft = t - t0;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), ut = ft * ft * (3 - 2 * ft);
  const c = (i, j, k) => hashInt(seed, x0 + i, y0 + j, t0 + k);
  const l = (a, b, u) => a + (b - a) * u;
  return 2 * l(l(l(c(0, 0, 0), c(1, 0, 0), ux), l(c(0, 1, 0), c(1, 1, 0), ux), uy), l(l(c(0, 0, 1), c(1, 0, 1), ux), l(c(0, 1, 1), c(1, 1, 1), ux), uy), ut) - 1;
}

export const BLUEPRINT = Object.freeze({
  R0: D.R0, halfKm: HALF,
  // A storm's CM1 minute: CM1's minute 40 (its first well-formed echo, about 170 km2 of 40 dBZ) is the engine storm at
  // firstEchoMin; past minute 130 the storm cycles back and forth through its mature window, minutes 96-130 (radarwork).
  firstEchoMin: 20, matureFrom: 96,
  // The map fades in with the storm's rotation (StormModeEngine rotatingShare) and out with its line organization, and
  // over the storm's first fadeInMin minutes.
  fadeInMin: [10, 20],
  // Radarwork's round edge (v13 EdgeRoundFadeKm): the map's echo fades to the engine's own over this many km inside its
  // edge, measured from its centre, so no square corner shows.
  edgeFadeKm: 8,
  // Where the map is quieter than the engine's echo it takes the echo down only near the storm's core (full within
  // lowerKm[0] of the centre, none beyond lowerKm[1]): CM1's clear inflow notch and the gap round the hook. Farther out it
  // only adds, so a storm's own rain shield and anvil rain beyond CM1's 23 km stay (2026-12-13: an old left-mover in a
  // stratiform shield had a hole cut round it).
  lowerKm: [12, 18],
  // The map gives way to the engine's own echo as the storm organizes into a line (lineShare over this range).
  lineFade: [0.15, 0.45],
  // ...and as its rain fails (storm.precipitation over this range): a supercell that is still rotating but whose
  // updraught and rain are dying shows the engine's own fading echo rather than CM1's mature one. A mature supercell's
  // rain runs at about 0.8-1.
  rainFade: [0.15, 0.5],
  // The blueprint's reflectivity levels (km).
  heights: [0.125, 1.125, 2.875, 5.625, 8.625, 12.125]
});

// ---- decode once: MEAN[f][cell], MODE[m][f][cell] in physical units
const raw = Buffer.from(D.Data, 'base64');
const MEAN = [], MODE = [];
{
  let p = 0;
  for (let f = 0; f < NF; f++) {
    const lo = D.MeanLo[f], hi = D.MeanHi[f], t = new Float32Array(NC);
    for (let c = 0; c < NC; c++) t[c] = lo + raw[p++] / 255 * (hi - lo);
    MEAN.push(t);
  }
  for (let m = 0; m < NM; m++) {
    const per = [];
    for (let f = 0; f < NF; f++) {
      const mx = D.ModeMax[f] / 127, t = new Float32Array(NC);
      for (let c = 0; c < NC; c++) { const b = raw[p++]; t[c] = (b > 127 ? b - 256 : b) * mx; }
      per.push(t);
    }
    MODE.push(per);
  }
}
const DBZ_FIELDS = [0, 1, 2, 3, 4, 5].map(k => D.Fields.indexOf(`dbz${k}`));
const MIN0 = D.Minutes[0], MIN1 = D.Minutes[D.Minutes.length - 1];

// The angle (radians) the maps' ahead axis sits right of the 0-6 km shear in each member (radarwork bpAxes / CM1PHI).
const MEMBER_PHI = D.Members.map(m => {
  const p = m.Hodograph.split(':'), kind = p[0];
  const shx = Number(p[p.length - 1]), shy = kind === 'qc' || kind === 'veer' ? Number(p[p.length - 2]) : 0;
  return Math.atan2(shy, shx) - Math.atan2(m.Motion[1], m.Motion[0]);
});

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ramp = (v, a, b) => clamp((v - a) / (b - a), 0, 1);

// The storm's CM1 minute for its age (minutes).
export function blueprintMinute(ageMin) {
  const m = MIN0 + Math.max(0, ageMin - BLUEPRINT.firstEchoMin);
  if (m <= MIN1) return m;
  const span = MIN1 - BLUEPRINT.matureFrom, k = (m - MIN1) % (2 * span);
  return k < span ? MIN1 - k : BLUEPRINT.matureFrom + (k - span);
}

// The sounding's own 0-1 km helicity from the environment's raised one (environmentSampling raised() with
// STORM_PROPENSITY, inverted): CM1's members are labelled with their soundings' own.
function unraised(r, gain = STORM_PROPENSITY.gain, s = STORM_PROPENSITY.scales.srh) {
  r = Math.max(0, Number(r) || 0);
  const b = gain * s - r;
  return (-b + Math.sqrt(b * b + 4 * r * s)) / 2;
}
// Mixing ratio (g/kg) of the surface air from its dewpoint (F), at 1000 hPa.
function mixingRatio(dewpointF) {
  const td = (Number(dewpointF) - 32) / 1.8, e = 6.112 * Math.exp(17.67 * td / (td + 243.5));
  return 622 * e / (1000 - e);
}

// The members' weights for an environment (radarwork BP.setEnv): Gaussian in shear, helicity and moisture over
// EnvScale; far from all of them, the nearest alone.
export function memberWeights(environment = {}) {
  const sc = D.EnvScale ?? { S6: 8, SRH1: 80, QV: 1.5 };
  const sh = environment.shear06, S6 = sh ? Math.hypot(sh.eastKt ?? 0, sh.northKt ?? 0) * KT : (Number(environment.bulkShear) || 0) * KT;
  const SRH1 = unraised(environment.srh);
  const QV = Number.isFinite(Number(environment.dewpoint)) ? mixingRatio(environment.dewpoint) : clamp(14 + ((Number(environment.cape) || 2200) - 2200) / 600, 12, 17);
  const d2 = D.Members.map(m => ((S6 - m.Env.S6) / sc.S6) ** 2 + ((SRH1 - m.Env.SRH1) / sc.SRH1) ** 2 + ((QV - m.Env.QV) / sc.QV) ** 2);
  let w = d2.map(d => Math.exp(-0.5 * d)), tot = w.reduce((a, b) => a + b, 0);
  if (tot < 1e-9) { const best = d2.indexOf(Math.min(...d2)); w = w.map((_, i) => (i === best ? 1 : 0)); tot = 1; }
  return { weights: w.map(x => x / tot), S6, SRH1, QV };
}

// The reflectivity maps (dBZ at the six heights) for member weights and a CM1 minute: one Float32Array of 6 x NC.
// Kept for a while by weights and half-minute, as storms of one environment share them.
const cache = new Map();
export function blueprintFrame(weights, minute) {
  const half = Math.round(clamp(minute, MIN0, MIN1) * 2) / 2;
  const key = `${weights.map(x => x.toFixed(3)).join(',')}@${half}`;
  let fr = cache.get(key);
  if (fr) return fr;
  const i = Math.min(D.Minutes.length - 1, Math.floor(half - MIN0)), j = Math.min(i + 1, D.Minutes.length - 1), t = half - D.Minutes[i];
  const amp = new Float64Array(NM);
  D.Members.forEach((m, k) => { const w = weights[k]; if (w > 1e-4) for (let q = 0; q < NM; q++) amp[q] += w * (m.Amp[q][i] + (m.Amp[q][j] - m.Amp[q][i]) * t); });
  fr = new Float32Array(6 * NC);
  for (let h = 0; h < 6; h++) {
    const f = DBZ_FIELDS[h], mean = MEAN[f];
    for (let c = 0; c < NC; c++) {
      let v = mean[c];
      for (let q = 0; q < NM; q++) v += amp[q] * MODE[q][f][c];
      fr[h * NC + c] = v;
    }
  }
  cache.set(key, fr);
  if (cache.size > 64) cache.delete(cache.keys().next().value);
  return fr;
}

// What the radar needs to shape one storm's echo, or null where its echo stays the engine's own: the map, its axes in
// the storm's frame (x east, y south km, as the echo's), and how strongly it shapes the echo.
export function stormBlueprint(storm, { rotatingShare, lineShare }) {
  if (!storm) return null;
  const ageMin = (Number(storm.ageHours) || 0) * 60;
  const weight = rotatingShare(storm) * (1 - ramp(lineShare(storm), BLUEPRINT.lineFade[0], BLUEPRINT.lineFade[1]))
    * ramp(ageMin, BLUEPRINT.fadeInMin[0], BLUEPRINT.fadeInMin[1]) * ramp(Number(storm.precipitation) || 0, BLUEPRINT.rainFade[0], BLUEPRINT.rainFade[1]);
  if (!(weight > 0.01)) return null;
  const env = storm.environment ?? {};
  const { weights } = memberWeights(env);
  const sh = env.shear06, se = sh?.eastKt ?? 0, sn = sh?.northKt ?? 0, smag = Math.hypot(se, sn);
  if (!(smag > 1)) return null;
  const mirror = storm.leftMover ? -1 : 1;
  const phi = mirror * weights.reduce((a, w, k) => a + w * MEMBER_PHI[k], 0);
  // shear (east, north) and the direction right of it, then the ahead axis that far right of the shear
  const ux = se / smag, un = sn / smag, rxE = un, rxN = -ux;
  const aE = ux * Math.cos(phi) + rxE * Math.sin(phi), aN = un * Math.cos(phi) + rxN * Math.sin(phi);
  return { frame: blueprintFrame(weights, blueprintMinute(ageMin)), aE, aN, mirror, weight, seed: seedOf(storm.id), turn: ageMin / EDDIES.evolveMin };
}

// The map's reflectivity (dBZ) at lx km east, ly km south of the storm's centre and z m above the ground, and how far
// inside its round edge the place is (0-1), and how far the map may take the echo down there, into out = { dbz, edge,
// lower }; false outside the map.
export function blueprintDbz(bp, lx, ly, z, out) {
  const n = -ly, s0 = lx * bp.aE + n * bp.aN, r0 = bp.mirror * (lx * bp.aN - n * bp.aE);
  // eddies: the maps are read a little off where each point is, by a pattern that moves with the storm (EDDIES)
  let s = s0, r = r0;
  for (let k = 0; k < EDDIES.octaves.length; k++) {
    const [km, a] = EDDIES.octaves[k], q = bp.seed + k * 97;
    s += a * noise3(q, s0 / km, r0 / km, bp.turn); r += a * noise3(q + 41, s0 / km, r0 / km, bp.turn);
  }
  const x = (s + HALF) / CELL, y = (r + HALF) / CELL;
  if (!(x >= 0 && y >= 0 && x <= N - 1 && y <= N - 1)) return false;
  const dist = Math.hypot(s, r), edge = clamp((HALF - dist) / BLUEPRINT.edgeFadeKm, 0, 1);
  if (!(edge > 0)) return false;
  let i = Math.floor(x), j = Math.floor(y);
  if (i >= N - 1) i = N - 2;
  if (j >= N - 1) j = N - 2;
  const tx = x - i, ty = y - j, c = j * N + i;   // row = right axis, column = ahead axis
  const at = h => { const t = bp.frame, o = h * NC + c, a = t[o] + (t[o + 1] - t[o]) * tx, b = t[o + N] + (t[o + N + 1] - t[o + N]) * tx; return a + (b - a) * ty; };
  const H = BLUEPRINT.heights, hk = z / 1000;
  let dbz;
  if (hk <= H[0]) dbz = at(0);
  else if (hk >= H[5]) dbz = at(5);
  else { let k = 0; while (hk > H[k + 1]) k++; const a = at(k), b = at(k + 1); dbz = a + (b - a) * (hk - H[k]) / (H[k + 1] - H[k]); }
  out.dbz = dbz; out.edge = edge; out.lower = edge * (1 - ramp(dist, BLUEPRINT.lowerKm[0], BLUEPRINT.lowerKm[1]));
  return true;
}
