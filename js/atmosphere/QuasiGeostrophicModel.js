// Two-layer quasi-geostrophic model: the large-scale flow that weather systems are made of.
// This is the standard doubly periodic form with a prescribed mean wind in each layer (strong
// aloft, weak below). The mean winds stand for the planet's north-south temperature contrast;
// that state is unstable, so waves, troughs and cyclones grow on it, move and decay on their
// own, indefinitely, and look statistically the same everywhere in the domain.
//
// The state is the potential vorticity of the disturbances in an upper (about 250 mb) and a
// lower (about 750 mb) layer:
//   q1 = lap(psi1) + F (psi2 - psi1)        q2 = lap(psi2) + F (psi1 - psi2)
//   dq_i/dt + U_i dq_i/dx + J(psi_i, q_i) + Qy_i dpsi_i/dx = thermal relaxation + drag (lower layer) + damping
//   Qy_1 = beta + F (U1 - U2)               Qy_2 = beta - F (U1 - U2)
// Winds follow from the streamfunctions and the temperature of the air between the layers
// from their difference, so mass, temperature and wind are consistent by construction
// (see docs/ATMOSPHERE-REDESIGN.md).
//
// Moisture (Lapeyre and Held 2004, linearised): the lower layer carries a moisture
// disturbance m on a mean that increases toward the warm south. Air holds more water the
// warmer it is (about 7% per K), so it condenses where m exceeds what the air's temperature
// allows; that happens where air rises and cools. The latent heat thickens the column, which
// is what makes lows deeper and tighter and the ascent ahead of them stronger.
//   dm/dt + U2 dm/dx + J(psi2, m) + v2 dm_mean/dy = evaporation - condensation
//   condensation = max(0, m - a T - deficit) / condensationHours,  a = dm_sat/dT
//
// Air near the ground: the temperature at the surface (as in the Eady model and surface
// quasi-geostrophic theory) is carried by the lower layer's flow over the whole domain, on a mean
// that falls northward much faster than the layer above (the ground's own contrast, set by
// surfaceGradientKPer1000Km), and drawn back toward that mean by the ground over
// surfaceRelaxationDays. Northerly flow behind a trough brings genuinely cold air from far
// away, and the flow's deformation packs the contrast into fronts. It is carried, not felt: it
// does not change the flow. The regional layer takes its low-level air masses from it.
//   d theta_s/dt + U2 d theta_s/dx + J(psi2, theta_s) - v2 G = -theta_s / surfaceRelaxationDays
//
// The model's own vertical motion is diagnosed each step: the change of thickness that the
// flow, the latent heat and radiation do not account for is the adiabatic cooling of rising
// air (or warming of sinking air). It carries both terms of the omega equation (vorticity
// advection and warm advection) and the ascent friction drives.
import { mulberry32 } from '../scenarios/math.js';

const DAY = 86400;

export const QG_DEFAULTS = Object.freeze({
  nx: 128, ny: 64, gridKm: 80,
  f0: 1e-4, beta: 1.6e-11,
  // Internal Rossby radius: sets the size of the systems. Smaller systems carry stronger
  // winds for the same pressure change and come more often (about every 2 days at 350 km,
  // every 3 at 550 km, where the lows were deep but their winds slack).
  // 2026-10-16: 350 to 400 km, the mean winds lower and the shear less (26.5/17 to 22/14):
  // a trough every day and a half or so, weaker than before, moving at about 1,300 km a day instead of
  // 1,900: moderate systems on most days and strong ones seldom.
  // With a system over the map every day, the world had outbreaks on 15% of days and no severe
  // weather on as many.
  deformationRadiusKm: 400,
  // Mean west wind of each layer. Their difference (the shear) decides how strong the systems
  // get: a little more of it and they overshoot, a lot more and they never settle. Adding the
  // same amount to both changes nothing about the systems except how fast they travel, so that
  // is how the strength of the flow aloft is set. The model has no mountains: the wind this
  // leaves near the ground is dealt with where the terrain is (the regional layer).
  // (22/14 to 23.5/13.5 later on 2026-10-16: the same mean wind, so the same travelling speed, but
  // more shear. With 8 m/s the systems sat only 3 times above the critical shear (beta times the
  // deformation radius squared, 2.6 m/s) and grew half as strong as before: low-level pressure
  // spread 3.5 hPa, the deepest lows -9.5 hPa, and no closed low on the map on any day. With 10
  // m/s: spread 7 hPa, lows -17 to -19, about 1,280 km a day.)
  // These are the winds at the jet stream's flanks less the jet (below): the mean wind of each
  // layer at a latitude is upperWindMs or lowerWindMs plus the jet's share there.
  // (23.5/13.5 until 2026-10-23, with no jet; upper 13.5 until 2026-11-18, below.)
  upperWindMs: 15.5, lowerWindMs: 3.5,
  // The jet stream (2026-10-23): the mean west wind is strongest at the domain's middle latitude
  // (where the region sits) and slack north and south of it, U(y) = U0 + A cos(2 pi (y - Ly/2) / Ly),
  // with A = jetMs + jetShearMs / 2 aloft and jetMs - jetShearMs / 2 below: jetMs stronger in both
  // layers at the core, and jetShearMs more shear between them there. With the same wind at every
  // latitude there was no slack flow for a trough to close off in: a closed 500 mb low over a
  // US-sized area 1% of the time and no cut-off lows (most spring days have one). With the jet:
  // 18-20% and 1-1.5 cut-offs a month, systems as strong as before (the core's extra shear makes
  // up for what the jet's shear across the flow takes), moving about 1,280 km a day instead of
  // 1,900, and the winds over the region about as before (500 mb about 19 m/s at the core).
  // Negative tilt was no more common with any jet tried (docs/FIX-PLAN-2026-10-22.md).
  // (2026-11-18, upperWindMs 13.5 -> 15.5 and jetShearMs 10 -> 14: supercells' storm-relative wind at anvil level
  // (9-10 km), which carries their rain off the updraught, was the HP range's: median 15.8 m/s, 67% under 18 (real
  // supercells about 20-25). Now 22.4 and 35%, 250 mb at storms 63 -> 84 kt, storms 40 -> 42 mph. Owner accepted the
  // regressions it brings (stronger tornadoes: EF4+ 0.64 -> 1.49%, tornado CIG1/2/3+ days 37.5/8.8/2.5 -> 56/22.5/10%,
  // hail 2 in+ 16 -> 21%). The sliders can only add wind aloft with more 0-6 km shear; tools/admin previews others.)
  // (2026-12-09, jetMs 10 -> 8.5 and jetShearMs 14 -> 12.5: with the map's low-level winds at real values and the
  // steering aimed at the best tornado setups, the warm sector's 500 mb jet on a median day was 75 kt and its deep shear
  // 74 kt, outbreak values on ordinary days (real 50-70 and 45-60). Over the band (2 seeds x 20 days,
  // tools/engine/outer-fingerprint.mjs): 500 mb wind 50 -> 46 kt (90th percentile 81 -> 77), 250 mb 72 -> 67, systems
  // 1,260 -> 1,020 km a day, troughs as deep (-311 m) and closed 500 mb lows 50 -> 60% of the time. On the map, 3 seeds
  // x 8 days: 500 mb jet 75 -> 68 kt, deep shear 74 -> 68, the day's deepest low 984 -> 988 hPa. Regression suite against
  // the original engine: nothing regressed; storms 45 -> 39 mph (median). Cutting both by 3 m/s took significant-wind
  // days 11 -> 1%, a regression, with storms at 38 mph.)
  jetMs: 8.5, jetShearMs: 12.5,
  // How wide the jet is (km between the latitudes where it has half its strength at the core; 2026-11-17, for the
  // admin tool's previews (tools/admin)). null: the cosine across the whole domain (its half-strength width is a third of the
  // domain's north-south length, 1,707 km), the widest a single jet can be. Narrower, the shape is exp(k (cos - 1))
  // about its mean, k set by the width; the mean state's curvature term and streamfunction follow it.
  jetWidthKm: null,
  // Radiation pulls the temperature disturbances back toward the mean state; drag slows the
  // lower layer. Together they set how strong the systems get.
  // Surface friction grows with the wind (drag force ~ speed squared): dragDays is the spin-down
  // time in light wind and it shortens as the low-level wind passes dragReferenceMs. This is
  // what stops strong systems from strengthening without limit.
  thermalRelaxationDays: 5, dragDays: 2, dragReferenceMs: 8, dampingHours: 6,
  // Moisture of the lower layer: saturation at the domain's middle latitude (g/kg), how far below
  // it the mean state is (relative humidity), how fast the surface brings the air back toward
  // that (days) and how fast excess vapour condenses (hours). latentHeatShare is the share of
  // the condensation's heat that warms the 250-750 mb column (0 turns the moisture off).
  saturationGkg: 9, meanHumidity: 0.95, evaporationDays: 4, condensationHours: 3, latentHeatShare: 1,
  // Air near the ground: north-south gradient of its mean temperature (K per 1000 km, colder
  // northward) and how fast the ground draws it back toward that mean (days).
  surfaceGradientKPer1000Km: 10, surfaceRelaxationDays: 3,
  // Moisture of the air near the ground (2026-10-16), carried the same way and as passively: a
  // mean that falls northward (g/kg per 1000 km: the Gulf's air to the northern Plains'), and the
  // ground and the sea drawing it back toward that mean over surfaceMoistureRelaxationDays.
  // Southerly flow brings moist air north over a whole region and northerly flow behind a front
  // dries one out; the regional layer takes its moisture from it as it takes its temperature.
  // (5 to 3 g/kg per 1000 km on 2026-10-17: with 5 the anomalies ran to +-6.5 g/kg, the Gulf's air
  // was under 13 g/kg a third of the time and the moist air covered under 15% of the map on 29% of
  // afternoons; with 3 about half the map is moist on a typical afternoon, CAPE median 1,700.)
  surfaceMoistureGradientGkgPer1000Km: 3, surfaceMoistureRelaxationDays: 2.5,
  // Passes of a 1-2-1 spreading of the latent heat over neighbouring cells. Without it the heat
  // came in 80 km patches that switched on and off from step to step, and the fronts below
  // flickered with them (they moved 1.6 times as far between analyses as the wind carried them;
  // 1.4 with two passes, 1.5 with no moisture at all; 4 seeds, 2026-10-16).
  latentHeatSpreadPasses: 2,
  // Size of the seeded disturbances the run starts from (potential vorticity, 1/s).
  initialNoise: 2e-5,
  timeStepSeconds: 300
});

// The settings retune may change on a running model.
export const RETUNABLE = Object.freeze(['jetMs', 'jetShearMs', 'jetWidthKm', 'upperWindMs', 'lowerWindMs']);

// The narrow jet's shape g = exp(k (cos t - 1)) (1 at the core; t the turn of the domain north-south from the middle
// latitude): k for a width (km between the latitudes where the shape about its mean, (g - mean) / (1 - mean), is one
// half), g's mean over the domain, and the integral over t of the shape about its mean from the core (a table over one
// turn; it ends where it started, as the shape's mean is 0).
const JET_TABLE = 2048;
function meanOfJetG(k) { let sum = 0; for (let i = 0; i < JET_TABLE; i++) sum += Math.exp(k * (Math.cos(2 * Math.PI * (i + 0.5) / JET_TABLE) - 1)); return sum / JET_TABLE; }
function jetIntegralTable(k, mean) {
  const table = new Float64Array(JET_TABLE + 1), dt = 2 * Math.PI / JET_TABLE, c = t => (Math.exp(k * (Math.cos(t) - 1)) - mean) / (1 - mean);
  for (let i = 0; i < JET_TABLE; i++) table[i + 1] = table[i] + dt * (c(i * dt) + c((i + 1) * dt)) / 2;
  const end = table[JET_TABLE];
  for (let i = 0; i <= JET_TABLE; i++) table[i] -= end * i / JET_TABLE;   // (rounding: close the loop)
  return table;
}
export function jetKappaFor(widthKm, lengthKm) {
  if (!(widthKm > 0) || widthKm >= lengthKm / 3 - 1e-6) return 0;
  const halfAngle = Math.PI * widthKm / lengthKm;
  const above = k => { const m = meanOfJetG(k); return (Math.exp(k * (Math.cos(halfAngle) - 1)) - m) / (1 - m) > 0.5; };
  let lo = 1e-4, hi = 400;   // (narrower: larger k)
  for (let i = 0; i < 50; i++) { const mid = Math.sqrt(lo * hi); if (above(mid)) lo = mid; else hi = mid; }
  return Math.sqrt(lo * hi);
}

export class QuasiGeostrophicModel {
  constructor(options = {}) {
    const p = this.params = { ...QG_DEFAULTS, ...options };
    this.nx = p.nx; this.ny = p.ny; this.d = p.gridKm * 1000;
    this.F = 1 / (p.deformationRadiusKm * 1000) ** 2;
    this.lengthX = this.nx * this.d; this.lengthY = this.ny * this.d;
    const n = this.nx * this.ny;
    this.q1 = new Float64Array(n); this.q2 = new Float64Array(n);
    this.psi1 = new Float64Array(n); this.psi2 = new Float64Array(n);
    // Lower-layer moisture disturbance (g/kg); rain falling now (g/kg per hour); adiabatic
    // cooling of rising air averaged over the last advance (K per hour, sinking negative).
    this.moisture = new Float64Array(n); this.rain = new Float64Array(n); this.ascentCooling = new Float64Array(n);
    this.surfaceTheta = new Float64Array(n);   // the ground-level air's temperature about its mean (K)
    this.surfaceMoisture = new Float64Array(n);   // ...and its moisture about its mean (g/kg)
    this.work = Array.from({ length: 8 }, () => new Float64Array(n));
    // The mean state row by row: each layer's west wind (m/s) and the north-south gradient of its
    // potential vorticity (beta, less the wind's curvature, and the shear's share), and the
    // shear's thermal gradient.
    this.upperMean = new Float64Array(this.ny); this.lowerMean = new Float64Array(this.ny);
    this.gradient1 = new Float64Array(this.ny); this.gradient2 = new Float64Array(this.ny);
    this.buildMeanState();
    this.buildTransforms();
    this.reset(options.seed ?? 1);
  }

  // The mean state row by row: each layer's west wind (m/s) and the north-south gradient of its potential vorticity
  // (beta, less the wind's curvature, and the shear's share). From the jet's settings; again by retune.
  buildMeanState() {
    const p = this.params, [a1, a2] = this.jetAmplitudes(), K = 2 * Math.PI / this.lengthY;
    this.jetKappa = jetKappaFor(p.jetWidthKm, this.lengthY / 1000);
    this.jetMeanG = this.jetKappa ? meanOfJetG(this.jetKappa) : 0;
    this.jetIntegralTable = this.jetKappa ? jetIntegralTable(this.jetKappa, this.jetMeanG) : null;
    for (let j = 0; j < this.ny; j++) {
      const y = this.y(j), c = this.jetShape(y);
      this.upperMean[j] = p.upperWindMs + a1 * c; this.lowerMean[j] = p.lowerWindMs + a2 * c;
      const shear = this.upperMean[j] - this.lowerMean[j];
      if (!this.jetKappa) {
        // (the cosine: minus its curvature is K^2 a c, written as before so the default model is unchanged to the bit)
        this.gradient1[j] = p.beta + K * K * a1 * c + this.F * shear;
        this.gradient2[j] = p.beta + K * K * a2 * c - this.F * shear;
      } else {
        const bend = this.jetCurvature(y);
        this.gradient1[j] = p.beta - a1 * bend + this.F * shear;
        this.gradient2[j] = p.beta - a2 * bend - this.F * shear;
      }
    }
  }

  // New settings for the jet and the mean west winds (jetMs, jetShearMs, jetWidthKm, upperWindMs, lowerWindMs) on a
  // model already running: its weather systems are kept and travel on in the new mean flow (the admin page's
  // previews, 2026-11-17).
  retune(changes = {}) {
    for (const key of RETUNABLE) if (key in changes) this.params[key] = changes[key] === null ? null : Number(changes[key]);
    this.buildMeanState();
  }

  // What a copy of the model needs to step on as this one would (the rest is worked out afresh each step), and the
  // potential vorticity of its layers, grouped as perturbations move them together (one group a layer here).
  get stateKeys() { return ['q1', 'q2', 'psi1', 'psi2', 'moisture', 'surfaceTheta', 'surfaceMoisture']; }
  get perturbationGroups() { return [[this.q1], [this.q2]]; }

  // Distance north of the southern edge (m) of row j.
  y(j) { return (j + 0.5) * this.d; }

  // The jet's shape at a distance north (1 at its core in the middle latitude, -1 at the domain's
  // northern and southern edges, which meet), and its strength in each layer (m/s).
  jetShape(northM) {
    const t = 2 * Math.PI * (northM - this.lengthY / 2) / this.lengthY;
    if (!this.jetKappa) return Math.cos(t);
    return (Math.exp(this.jetKappa * (Math.cos(t) - 1)) - this.jetMeanG) / (1 - this.jetMeanG);
  }
  // The narrow shape's second derivative northward (per m^2).
  jetCurvature(northM) {
    const K = 2 * Math.PI / this.lengthY, t = K * (northM - this.lengthY / 2), k = this.jetKappa;
    return K * K * (k * k * Math.sin(t) ** 2 - k * Math.cos(t)) * Math.exp(k * (Math.cos(t) - 1)) / (1 - this.jetMeanG);
  }
  // The narrow shape's integral northward from the middle latitude (m).
  jetIntegral(northM) {
    const K = 2 * Math.PI / this.lengthY, t = K * (northM - this.lengthY / 2), table = this.jetIntegralTable, n = table.length - 1;
    const u = ((((t / (2 * Math.PI)) % 1) + 1) % 1) * n, i = Math.min(n - 1, Math.floor(u)), f = u - i;
    return (table[i] + f * (table[i + 1] - table[i])) / K;
  }
  jetAmplitudes() { const p = this.params, jet = p.jetMs ?? 0, shear = p.jetShearMs ?? 0; return [jet + shear / 2, jet - shear / 2]; }
  // The mean state's streamfunction of each layer at a distance north (its west wind is minus its
  // northward derivative): U0 y and the jet's share.
  meanStreamfunction(northM) {
    const p = this.params, K = 2 * Math.PI / this.lengthY, [a1, a2] = this.jetAmplitudes();
    if (this.jetKappa) { const s = this.jetIntegral(northM); return [-p.upperWindMs * northM - a1 * s, -p.lowerWindMs * northM - a2 * s]; }
    const s = Math.sin(K * (northM - this.lengthY / 2));
    return [-p.upperWindMs * northM - a1 / K * s, -p.lowerWindMs * northM - a2 / K * s];
  }
  // Each layer's mean west wind at a distance north (m/s).
  meanWinds(northM) { const p = this.params, c = this.jetShape(northM), [a1, a2] = this.jetAmplitudes(); return [p.upperWindMs + a1 * c, p.lowerWindMs + a2 * c]; }

  reset(seed = 1) {
    const random = mulberry32(Number(seed) >>> 0);
    for (let k = 0; k < this.q1.length; k++) { const noise = this.params.initialNoise * (random() - 0.5); this.q1[k] = noise; this.q2[k] = -noise; }
    this.moisture.fill(0); this.rain.fill(0); this.ascentCooling.fill(0); this.surfaceTheta.fill(0); this.surfaceMoisture.fill(0);
    this.time = 0; this.history = [];
    this.invert();
  }

  buildTransforms() {
    const { nx } = this;
    this.kCount = Math.floor(nx / 2) + 1;
    this.cos = []; this.sin = [];
    for (let k = 0; k < this.kCount; k++) {
      const c = new Float64Array(nx), s = new Float64Array(nx);
      for (let i = 0; i < nx; i++) { c[i] = Math.cos(2 * Math.PI * k * i / nx); s[i] = Math.sin(2 * Math.PI * k * i / nx); }
      this.cos.push(c); this.sin.push(s);
    }
    this.k2 = Float64Array.from({ length: this.kCount }, (_, k) => (2 - 2 * Math.cos(2 * Math.PI * k / nx)) / (this.d * this.d));
  }

  // The same solve with fast Fourier transforms along x (the number of columns must be a power
  // of two). It gives the same answer to within rounding, several times sooner, but not the
  // same last digits, and over many days those would grow into a different history. So the
  // live world keeps the plain transforms below; a forecast run, which is not held to the
  // last digit, sets `fastTransforms` (see DayOneOutlook.js).
  solveFast(rhs, lambda, out) {
    const { nx, ny, d, kCount } = this, off = 1 / (d * d), fast = this.fast ??= this.buildFast();
    const { fr, fi, specRe, specIm, re, im, cp, z } = fast;
    for (let j = 0; j < ny; j++) {
      const row = j * nx;
      for (let i = 0; i < nx; i++) { fr[i] = rhs[row + i]; fi[i] = 0; }
      this.fft(fr, fi, -1);
      for (let k = 0; k < kCount; k++) { specRe[k * ny + j] = fr[k] / nx; specIm[k * ny + j] = fi[k] / nx; }
    }
    for (let k = 0; k < kCount; k++) {
      const base = k * ny;
      for (let j = 0; j < ny; j++) { re[j] = specRe[base + j]; im[j] = specIm[base + j]; }
      const diagonal = -2 * off - this.k2[k] - Math.max(lambda, k === 0 ? 1e-13 : 0), gamma = -diagonal;
      const thomas = values => {
        const first = diagonal - gamma, last = diagonal - off * off / gamma;
        cp[0] = off / first; values[0] /= first;
        for (let j = 1; j < ny; j++) { const m = (j === ny - 1 ? last : diagonal) - off * cp[j - 1]; cp[j] = off / m; values[j] = (values[j] - off * values[j - 1]) / m; }
        for (let j = ny - 2; j >= 0; j--) values[j] -= cp[j] * values[j + 1];
      };
      z.fill(0); z[0] = gamma; z[ny - 1] = off;
      thomas(z); thomas(re); thomas(im);
      const denominator = 1 + z[0] + off * z[ny - 1] / gamma;
      const a = (re[0] + off * re[ny - 1] / gamma) / denominator, b = (im[0] + off * im[ny - 1] / gamma) / denominator;
      for (let j = 0; j < ny; j++) { specRe[base + j] = re[j] - a * z[j]; specIm[base + j] = im[j] - b * z[j]; }
    }
    for (let j = 0; j < ny; j++) {
      // The harmonics above the middle one mirror those below it (the field is real).
      for (let k = 0; k < kCount; k++) { fr[k] = specRe[k * ny + j]; fi[k] = specIm[k * ny + j]; }
      for (let k = kCount; k < nx; k++) { fr[k] = fr[nx - k]; fi[k] = -fi[nx - k]; }
      this.fft(fr, fi, 1);
      const row = j * nx;
      for (let i = 0; i < nx; i++) out[row + i] = fr[i];
    }
    return out;
  }

  buildFast() {
    const { nx, ny, kCount } = this, bits = Math.log2(nx), reverse = new Uint16Array(nx);
    for (let i = 0; i < nx; i++) { let r = 0; for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b); reverse[i] = r; }
    return {
      reverse, cos: Float64Array.from({ length: nx / 2 }, (_, i) => Math.cos(2 * Math.PI * i / nx)), sin: Float64Array.from({ length: nx / 2 }, (_, i) => Math.sin(2 * Math.PI * i / nx)),
      fr: new Float64Array(nx), fi: new Float64Array(nx), specRe: new Float64Array(kCount * ny), specIm: new Float64Array(kCount * ny),
      re: new Float64Array(ny), im: new Float64Array(ny), cp: new Float64Array(ny), z: new Float64Array(ny)
    };
  }

  // In-place Fourier transform of a row (sign -1: forward; +1: back, not divided by the length).
  fft(re, im, sign) {
    const { nx } = this, { reverse, cos, sin } = this.fast;
    for (let i = 0; i < nx; i++) { const r = reverse[i]; if (r > i) { let t = re[i]; re[i] = re[r]; re[r] = t; t = im[i]; im[i] = im[r]; im[r] = t; } }
    for (let size = 2; size <= nx; size <<= 1) {
      const half = size >> 1, stride = nx / size;
      for (let start = 0; start < nx; start += size) for (let k = 0; k < half; k++) {
        const c = cos[k * stride], s = sign * sin[k * stride], p = start + k, q = p + half;
        const tr = re[q] * c - im[q] * s, ti = re[q] * s + im[q] * c;
        re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti;
      }
    }
  }

  // Solves (lap - lambda) psi = rhs, periodic in both directions: Fourier in x, a cyclic
  // tridiagonal system in y for each harmonic.
  // (Every sum is added up in the same order as the plain loops would, so the answer is the
  // same to the last digit; the loops only work on four rows, or four harmonics, at a time,
  // which lets the processor overlap them.)
  solve(rhs, lambda, out) {
    if (this.fastTransforms && Number.isInteger(Math.log2(this.nx))) return this.solveFast(rhs, lambda, out);
    const { nx, ny, d, kCount } = this, off = 1 / (d * d);
    const plain = this.plain ??= { re: new Float64Array(ny), im: new Float64Array(ny), cp: new Float64Array(ny), z: new Float64Array(ny), specRe: new Float64Array(kCount * ny), specIm: new Float64Array(kCount * ny) };
    const { re, im, cp, z, specRe, specIm } = plain;
    for (let k = 0; k < kCount; k++) {
      const c = this.cos[k], s = this.sin[k];
      let j = 0;
      for (; j + 3 < ny; j += 4) {
        let a0 = 0, b0 = 0, a1 = 0, b1 = 0, a2 = 0, b2 = 0, a3 = 0, b3 = 0;
        const r0 = j * nx, r1 = r0 + nx, r2 = r1 + nx, r3 = r2 + nx;
        for (let i = 0; i < nx; i++) {
          const ci = c[i], si = s[i];
          let v = rhs[r0 + i]; a0 += v * ci; b0 -= v * si;
          v = rhs[r1 + i]; a1 += v * ci; b1 -= v * si;
          v = rhs[r2 + i]; a2 += v * ci; b2 -= v * si;
          v = rhs[r3 + i]; a3 += v * ci; b3 -= v * si;
        }
        re[j] = a0 / nx; im[j] = b0 / nx; re[j + 1] = a1 / nx; im[j + 1] = b1 / nx;
        re[j + 2] = a2 / nx; im[j + 2] = b2 / nx; re[j + 3] = a3 / nx; im[j + 3] = b3 / nx;
      }
      for (; j < ny; j++) {
        let a = 0, b = 0;
        const row = j * nx;
        for (let i = 0; i < nx; i++) { const v = rhs[row + i]; a += v * c[i]; b -= v * s[i]; }
        re[j] = a / nx; im[j] = b / nx;
      }
      // The domain mean of the streamfunction is arbitrary; a vanishing lambda pins it.
      const diagonal = -2 * off - this.k2[k] - Math.max(lambda, k === 0 ? 1e-13 : 0);
      // Cyclic tridiagonal by Sherman-Morrison: A = B + u v^T with u = (gamma, 0, .., off),
      // v = (1, 0, .., off / gamma).
      const gamma = -diagonal;
      const thomas = values => {
        const first = diagonal - gamma, last = diagonal - off * off / gamma;
        cp[0] = off / first; values[0] /= first;
        for (let j = 1; j < ny; j++) {
          const m = (j === ny - 1 ? last : diagonal) - off * cp[j - 1];
          cp[j] = off / m; values[j] = (values[j] - off * values[j - 1]) / m;
        }
        for (let j = ny - 2; j >= 0; j--) values[j] -= cp[j] * values[j + 1];
      };
      z.fill(0); z[0] = gamma; z[ny - 1] = off;
      thomas(z); thomas(re); thomas(im);
      const denominator = 1 + z[0] + off * z[ny - 1] / gamma;
      const fr = (re[0] + off * re[ny - 1] / gamma) / denominator, fi = (im[0] + off * im[ny - 1] / gamma) / denominator;
      const weight = k === 0 || (nx % 2 === 0 && k === nx / 2) ? 1 : 2;
      for (let j = 0; j < ny; j++) { specRe[k * ny + j] = (re[j] - fr * z[j]) * weight; specIm[k * ny + j] = (im[j] - fi * z[j]) * weight; }
    }
    // Back to the grid: each point adds up the harmonics in order, k = 0 first.
    out.fill(0);
    for (let j = 0; j < ny; j++) {
      const row = j * nx;
      let k = 0;
      for (; k + 3 < kCount; k += 4) {
        const a0 = specRe[k * ny + j], b0 = specIm[k * ny + j], a1 = specRe[(k + 1) * ny + j], b1 = specIm[(k + 1) * ny + j];
        const a2 = specRe[(k + 2) * ny + j], b2 = specIm[(k + 2) * ny + j], a3 = specRe[(k + 3) * ny + j], b3 = specIm[(k + 3) * ny + j];
        const c0 = this.cos[k], s0 = this.sin[k], c1 = this.cos[k + 1], s1 = this.sin[k + 1], c2 = this.cos[k + 2], s2 = this.sin[k + 2], c3 = this.cos[k + 3], s3 = this.sin[k + 3];
        for (let i = 0; i < nx; i++) {
          let v = out[row + i];
          v += a0 * c0[i] - b0 * s0[i]; v += a1 * c1[i] - b1 * s1[i]; v += a2 * c2[i] - b2 * s2[i]; v += a3 * c3[i] - b3 * s3[i];
          out[row + i] = v;
        }
      }
      for (; k < kCount; k++) {
        const a = specRe[k * ny + j], b = specIm[k * ny + j], c = this.cos[k], s = this.sin[k];
        for (let i = 0; i < nx; i++) out[row + i] += a * c[i] - b * s[i];
      }
    }
    return out;
  }

  // Streamfunctions from the potential vorticity: the layer mean obeys a Poisson equation,
  // the layer difference a Helmholtz equation.
  invert() {
    const [sum, difference, barotropic, baroclinic] = this.work, n = sum.length;
    for (let i = 0; i < n; i++) { sum[i] = (this.q1[i] + this.q2[i]) / 2; difference[i] = (this.q1[i] - this.q2[i]) / 2; }
    this.solve(sum, 0, barotropic);
    this.solve(difference, 2 * this.F, baroclinic);
    // The mean of the layer-average streamfunction over the domain is arbitrary (it carries no
    // wind) and drifts; it is set to zero so that pressures read from it do not drift with it.
    let level = 0;
    for (let i = 0; i < n; i++) level += barotropic[i] / n;
    for (let i = 0; i < n; i++) { this.psi1[i] = barotropic[i] - level + baroclinic[i]; this.psi2[i] = barotropic[i] - level - baroclinic[i]; }
  }

  index(i, j) { const { nx, ny } = this; return ((j % ny + ny) % ny) * nx + ((i % nx + nx) % nx); }

  // The neighbours of each column (east, west) and the start of the rows either side of each
  // row (north, south), all wrapping around: the stencils below look them up instead of
  // working them out at every point.
  neighbours() {
    const { nx, ny } = this;
    return this.wrap ??= {
      east: Int32Array.from({ length: nx }, (_, i) => (i + 1) % nx), west: Int32Array.from({ length: nx }, (_, i) => (i - 1 + nx) % nx),
      north: Int32Array.from({ length: ny }, (_, j) => ((j + 1) % ny) * nx), south: Int32Array.from({ length: ny }, (_, j) => ((j - 1 + ny) % ny) * nx)
    };
  }

  // Arakawa (1966) energy- and enstrophy-conserving Jacobian J(psi, q).
  jacobian(psi, q, out) {
    const { nx, ny, d } = this, scale = 1 / (12 * d * d), { east, west, north, south } = this.neighbours();
    for (let j = 0; j < ny; j++) {
      const jn = north[j], js = south[j], jc = j * nx;
      for (let i = 0; i < nx; i++) {
        const e = east[i], w = west[i];
        const pe = psi[jc + e], pw = psi[jc + w], pn = psi[jn + i], ps = psi[js + i], pne = psi[jn + e], pnw = psi[jn + w], pse = psi[js + e], psw = psi[js + w];
        const qe = q[jc + e], qw = q[jc + w], qn = q[jn + i], qs = q[js + i], qne = q[jn + e], qnw = q[jn + w], qse = q[js + e], qsw = q[js + w];
        out[jc + i] = scale * (
          (pe - pw) * (qn - qs) - (pn - ps) * (qe - qw)
          + pe * (qne - qse) - pw * (qnw - qsw) - pn * (qne - qnw) + ps * (qse - qsw)
          + qn * (pne - pnw) - qs * (pse - psw) - qe * (pne - pse) + qw * (pnw - psw));
      }
    }
    return out;
  }

  laplacian(field, out) {
    const { nx, ny, d } = this, inv = 1 / (d * d), { east, west, north, south } = this.neighbours();
    for (let j = 0; j < ny; j++) {
      const jn = north[j], js = south[j], jc = j * nx;
      for (let i = 0; i < nx; i++) out[jc + i] = (field[jc + east[i]] + field[jc + west[i]] + field[jn + i] + field[js + i] - 4 * field[jc + i]) * inv;
    }
    return out;
  }

  tendencies() {
    const { nx, ny, d, F, params: p, psi1, psi2, q1, q2 } = this, n = nx * ny, { east, west, north, south } = this.neighbours();
    const t1 = new Float64Array(n), t2 = new Float64Array(n);
    const [, , , , j1, j2, lap, lap2] = this.work;
    this.jacobian(psi1, q1, j1); this.jacobian(psi2, q2, j2);
    const drag = 1 / (p.dragDays * DAY), half = 1 / (2 * d), relax = F / (p.thermalRelaxationDays * DAY), reference = p.dragReferenceMs;
    const vorticity2 = this.laplacian(psi2, lap);
    for (let j = 0; j < ny; j++) {
      const row = j * nx, jn = north[j], js = south[j], upper = this.upperMean[j], lower = this.lowerMean[j], gradient1 = this.gradient1[j], gradient2 = this.gradient2[j];
      for (let i = 0; i < nx; i++) {
        const k = row + i, e = row + east[i], w = row + west[i], cooling = relax * (psi1[k] - psi2[k]);
        t1[k] = cooling - j1[k] - upper * (q1[e] - q1[w]) * half - gradient1 * (psi1[e] - psi1[w]) * half;
        const u2 = -(psi2[jn + i] - psi2[js + i]) * half, v2 = (psi2[e] - psi2[w]) * half;
        const friction = drag * (1 + Math.hypot(u2, v2) / reference);
        t2[k] = -cooling - j2[k] - lower * (q2[e] - q2[w]) * half - gradient2 * (psi2[e] - psi2[w]) * half - friction * vorticity2[k];
      }
    }
    // Scale-selective (biharmonic) damping of the smallest resolved features.
    const nu = d ** 4 / (64 * p.dampingHours * 3600);
    for (const [q, t] of [[q1, t1], [q2, t2]]) {
      this.laplacian(q, lap); this.laplacian(lap, lap2);
      for (let k = 0; k < n; k++) t[k] -= nu * lap2[k];
    }
    // Air near the ground, carried by the lower layer's flow.
    const ts = new Float64Array(n), surface = this.surfaceTheta, jt = this.jacobian(psi2, surface, lap);
    const surfaceGradient = p.surfaceGradientKPer1000Km / 1e6, surfaceRelax = 1 / (p.surfaceRelaxationDays * DAY);
    for (let j = 0; j < ny; j++) for (let i = 0, row = j * nx; i < nx; i++) {
      const k = row + i, e = row + east[i], w = row + west[i], v2 = (psi2[e] - psi2[w]) * half;
      ts[k] = -jt[k] - this.lowerMean[j] * (surface[e] - surface[w]) * half + v2 * surfaceGradient - surface[k] * surfaceRelax;
    }
    this.laplacian(surface, lap); this.laplacian(lap, lap2);
    for (let k = 0; k < n; k++) ts[k] -= nu * lap2[k];
    // Its moisture, the same way.
    const tq = new Float64Array(n), wet = this.surfaceMoisture, jq = this.jacobian(psi2, wet, lap);
    const moistureGradient = p.surfaceMoistureGradientGkgPer1000Km / 1e6, moistureRelax = 1 / (p.surfaceMoistureRelaxationDays * DAY);
    for (let j = 0; j < ny; j++) for (let i = 0, row = j * nx; i < nx; i++) {
      const k = row + i, e = row + east[i], w = row + west[i], v2 = (psi2[e] - psi2[w]) * half;
      tq[k] = -jq[k] - this.lowerMean[j] * (wet[e] - wet[w]) * half + v2 * moistureGradient - wet[k] * moistureRelax;
    }
    this.laplacian(wet, lap); this.laplacian(lap, lap2);
    for (let k = 0; k < n; k++) tq[k] -= nu * lap2[k];
    // Moisture and the latent heat of its condensation (thickness tendency, m^2/s per s).
    const heat = this.heatTendency ??= new Float64Array(n);
    heat.fill(0);
    if (!(p.latentHeatShare > 0)) return [t1, t2, null, ts, tq];
    const tm = new Float64Array(n), m = this.moisture, jm = this.jacobian(psi2, m, lap);
    const a = this.saturationSlope(), deficit = (1 - p.meanHumidity) * p.saturationGkg;
    const kelvin = this.kelvinPerThickness(), toThickness = 2.5 * p.latentHeatShare / kelvin;   // 2.5 K per g/kg condensed
    const condensationSeconds = p.condensationHours * 3600, evaporationSeconds = p.evaporationDays * DAY;
    for (let j = 0; j < ny; j++) for (let i = 0, row = j * nx; i < nx; i++) {
      const k = row + i, e = row + east[i], w = row + west[i];
      const v2 = (psi2[e] - psi2[w]) * half, temperature = kelvin * (psi1[k] - psi2[k]), meanGradient = p.meanHumidity * a * this.meanTemperatureGradient(this.y(j));
      const condensation = Math.max(0, m[k] - a * temperature - deficit) / condensationSeconds;
      tm[k] = -jm[k] - this.lowerMean[j] * (m[e] - m[w]) * half - v2 * meanGradient - m[k] / evaporationSeconds - condensation;
      heat[k] = toThickness * condensation;
    }
    // Radiation removes on average what condensation adds (the mean state already holds that
    // balance), so the heating only moves warmth about: the domain mean is taken out.
    // The heat a storm system releases is spread by the storms and the gravity waves around them
    // over more than one 80 km cell.
    for (let pass = 0; pass < p.latentHeatSpreadPasses; pass++) {
      const spread = this.work[6];
      for (let j = 0; j < ny; j++) for (let i = 0, row = j * nx; i < nx; i++) {
        const k = row + i, e = row + east[i], w = row + west[i], nn = north[j] + i, ss = south[j] + i;
        spread[k] = (4 * heat[k] + heat[e] + heat[w] + heat[nn] + heat[ss]) / 8;
      }
      heat.set(spread);
    }
    let meanHeat = 0;
    for (let k = 0; k < n; k++) meanHeat += heat[k] / n;
    this.meanHeat = meanHeat;
    for (let k = 0; k < n; k++) {
      heat[k] -= meanHeat;
      // Heating thickens the column (q1 holds -F tau, q2 +F tau).
      t1[k] -= F * heat[k]; t2[k] += F * heat[k];
    }
    this.laplacian(m, lap); this.laplacian(lap, lap2);
    for (let k = 0; k < n; k++) tm[k] -= nu * lap2[k];
    return [t1, t2, tm, ts, tq];
  }

  // Kelvin of layer temperature per unit of thickness streamfunction (hydrostatic, 250-750 mb).
  kelvinPerThickness() { return this.params.f0 / (287 * Math.log(3)); }
  // Change of saturation moisture with temperature (g/kg per K), about 7% per K.
  saturationSlope() { return 0.07 * this.params.saturationGkg; }
  // North-south gradient of the mean layer temperature (K per m; negative: colder northward) at a
  // distance north (steepest under the jet's core).
  meanTemperatureGradient(northM = this.lengthY / 2) { const [u1, u2] = this.meanWinds(northM); return -(u1 - u2) * this.kelvinPerThickness(); }

  // One time step (third-order Adams-Bashforth, lower order while starting).
  step() {
    const dt = this.params.timeStepSeconds, now = this.tendencies(), h = this.history, n = this.q1.length;
    const c = h.length >= 2 ? [23 / 12, -16 / 12, 5 / 12] : h.length === 1 ? [1.5, -0.5, 0] : [1, 0, 0];
    const before = this.thicknessBefore ??= new Float64Array(n);
    for (let k = 0; k < n; k++) before[k] = this.psi1[k] - this.psi2[k];
    for (let layer = 0; layer < now.length; layer++) {
      const q = [this.q1, this.q2, this.moisture, this.surfaceTheta, this.surfaceMoisture][layer], t0 = now[layer], t1 = h[0]?.[layer], t2 = h[1]?.[layer];
      if (!t0) continue;
      for (let k = 0; k < n; k++) q[k] += dt * (c[0] * t0[k] + (t1 ? c[1] * t1[k] : 0) + (t2 ? c[2] * t2[k] : 0));
    }
    this.history = [now, h[0]].filter(Boolean);
    this.time += dt;
    this.invert();
    this.accumulateAscent(before, dt);
  }

  // Adiabatic cooling of rising air over the last step (K/s, added to a running sum): the
  // change of thickness less what the mean-layer flow carried in, the latent heat and radiation.
  accumulateAscent(before, dt) {
    const { nx, ny, d, params: p } = this, n = nx * ny, half = 1 / (2 * d), kelvin = this.kelvinPerThickness(), { east, west } = this.neighbours();
    const [mean, thickness, , , advection] = this.work;
    for (let k = 0; k < n; k++) { mean[k] = (this.psi1[k] + this.psi2[k]) / 2; thickness[k] = this.psi1[k] - this.psi2[k]; }
    this.jacobian(mean, thickness, advection);
    const radiation = 1 / (p.thermalRelaxationDays * DAY);
    const sum = this.ascentSum ??= new Float64Array(n), heat = this.heatTendency;
    for (let j = 0; j < ny; j++) for (let i = 0, row = j * nx; i < nx; i++) {
      const k = row + i, e = row + east[i], w = row + west[i], meanWind = (this.upperMean[j] + this.lowerMean[j]) / 2, shear = this.upperMean[j] - this.lowerMean[j];
      const followingFlow = (thickness[k] - before[k]) / dt + advection[k] + meanWind * (thickness[e] - thickness[w]) * half - shear * (mean[e] - mean[w]) * half;
      sum[k] -= kelvin * (followingFlow - (heat?.[k] ?? 0) + radiation * thickness[k]);
      this.rain[k] = p.latentHeatShare > 0 ? Math.max(0, (heat?.[k] ?? 0) + (this.meanHeat ?? 0)) * kelvin / (2.5 * p.latentHeatShare) * 3600 : 0;
    }
    this.ascentSteps = (this.ascentSteps ?? 0) + 1;
  }

  advance(seconds) {
    this.ascentSum?.fill(0); this.ascentSteps = 0;
    for (let s = 0; s < seconds - 1e-6; s += this.params.timeStepSeconds) this.step();
    if (this.ascentSteps) for (let k = 0; k < this.ascentCooling.length; k++) this.ascentCooling[k] = this.ascentSum[k] / this.ascentSteps * 3600;
  }

  // Thickness (psi1 - psi2) of the mean state at a distance north (m): it thins northward,
  // which is the colder air there.
  meanThickness(northM) { const [s1, s2] = this.meanStreamfunction(northM); return s1 - s2; }
  // ...and the mean of the two layers' streamfunctions there (the 500 mb height's mean state).
  meanMidStreamfunction(northM) { const [s1, s2] = this.meanStreamfunction(northM); return (s1 + s2) / 2; }

  // Physical fields at a grid point (i east, j north; both wrap around).
  fieldsAt(i, j) {
    const { d, params: p } = this, k = this.index(i, j);
    const wind = (psi, mean) => ({ u: mean - (psi[this.index(i, j + 1)] - psi[this.index(i, j - 1)]) / (2 * d), v: (psi[this.index(i + 1, j)] - psi[this.index(i - 1, j)]) / (2 * d) });
    const upper = wind(this.psi1, this.upperMean[((j % this.ny) + this.ny) % this.ny]), lower = wind(this.psi2, this.lowerMean[((j % this.ny) + this.ny) % this.ny]);
    // Streamfunctions including the mean flow (not periodic northward), on the unwrapped row.
    const north = this.y(j), [mean1, mean2] = this.meanStreamfunction(north), total1 = this.psi1[k] + mean1, total2 = this.psi2[k] + mean2;
    const thickness = total1 - total2;
    return {
      upperWind: upper, lowerWind: lower,
      // Each layer's mean west wind here (the jet's share of the wind above).
      upperMeanU: this.upperMean[((j % this.ny) + this.ny) % this.ny], lowerMeanU: this.lowerMean[((j % this.ny) + this.ny) % this.ny],
      // The lower layer's weather systems alone (its streamfunction without the mean flow).
      lowerDisturbanceStreamfunction: this.psi2[k],
      midWind: { u: (upper.u + lower.u) / 2, v: (upper.v + lower.v) / 2 },
      // Surface: the lower-layer flow carried down to 1000 mb along the shear.
      surfaceWind: { u: lower.u - 0.5 * (upper.u - lower.u), v: lower.v - 0.5 * (upper.v - lower.v) },
      surfaceStreamfunction: total2 - 0.5 * thickness,
      midStreamfunction: (total1 + total2) / 2,
      // Mean temperature of the 250-750 mb layer (K, relative to the southern edge; hydrostatic).
      layerTemperatureK: p.f0 * thickness / (287 * Math.log(3)),
      // Cooling of rising air (K per hour; sinking negative) over the last advance, the
      // lower layer's moisture disturbance (g/kg) and its rain (g/kg per hour).
      ascentCoolingKh: this.ascentCooling[k], moistureGkg: this.moisture[k], rainGkgH: this.rain[k],
      // The ground-level air's temperature about its mean (K; the mean's north-south fall is the
      // caller's: surfaceGradientKPer1000Km).
      surfaceThetaK: this.surfaceTheta[k],
      // ...and its moisture about its mean (g/kg; the mean's fall northward is the caller's:
      // surfaceMoistureGradientGkgPer1000Km).
      surfaceMoistureGkg: this.surfaceMoisture[k]
    };
  }
}
