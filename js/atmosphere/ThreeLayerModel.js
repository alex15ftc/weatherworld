// Three-layer quasi-geostrophic model (docs/THREE-LAYER-DESIGN.md): the two-layer model's weather systems with a second
// vertical structure, so the lower troposphere can carry its own temperature contrast and the wind can turn with height
// through it.
//
// Layers: 1 (top, about 250 mb, the upper half of the column by mass), 2 (middle, about 600 mb) and 3 (bottom, about
// 850 mb), with layerShares of the column's mass (H). The two-layer model's lower layer is the mass-weighted mean of
// layers 2 and 3, written psi2 / q2-free as before so every reader of the old model keeps working:
//   q1 = lap(psi1) + F1  (psim - psi1)
//   qm = lap(psim) + F2a (psi1 - psim) + F2b (psib - psim)
//   qb = lap(psib) + F3  (psim - psib)
// F1 = A/H1, F2a = A/H2, F2b = B/H2, F3 = B/H3, with A and B (f0^2 over each interface's reduced gravity) chosen so the
// first baroclinic mode's eigenvalue is the two-layer model's 2F (the same systems: size, spacing, growth) and the second's
// is 1/secondRadiusKm^2.
//
// Reduction (gate 0): with secondRadiusKm small (a stiff lower interface) layers 2 and 3 move as one, and their
// mass-weighted mean obeys the two-layer model's lower-layer equation term for term: its potential vorticity, mean-flow
// gradient, relaxation, drag (bottom layer's drag scaled by (H2+H3)/H3), latent heat and moisture. So the old model's
// climate is still there before the second mode is given anything to do (lowShearMs, latentHeatLowerShare).
import { QuasiGeostrophicModel, QG_DEFAULTS } from './QuasiGeostrophicModel.js';
import { mulberry32 } from '../scenarios/math.js';

const DAY = 86400;

export const THREE_LAYER_DEFAULTS = Object.freeze({
  ...QG_DEFAULTS,
  // Shares of the column's mass in the top, middle and bottom layers. The top layer is the two-layer model's upper one
  // (H1 = 0.5); the lower one is split 0.2 / 0.3 (about 500-700 and 700-1000 mb).
  layerShares: [0.5, 0.2, 0.3],
  // The second baroclinic mode's radius (km). Small: a stiff lower interface and the two-layer model back (the reduction).
  secondRadiusKm: 40,
  // The lower troposphere's own north-south contrast: the mean wind's difference between the middle and bottom layers
  // (m/s), a constant part and a share following the jet's shape. 0: none (the reduction).
  lowShearMs: 0, lowShearJetMs: 0,
  // Share of the latent heat that thickens the lower interface instead of the upper one. 0: all of it the upper (as the
  // two-layer model's single interface).
  latentHeatLowerShare: 0,
  // How fast radiation draws the lower interface back (days); null: as thermalRelaxationDays.
  lowerRelaxationDays: null,
  // How fast the second mode's own disturbances are damped (days; null: not at all). At secondRadiusKm 100 its structures
  // are little more than one grid length (80 km), so the model cannot follow them: left free they grew into low-level wind
  // disturbances of 15-30 kt that no weather system made (2026-12-08: the warm sector's 850 mb wind then stopped tracking
  // outbreaks, rank correlation with EF2+ 0.09 against 0.50 with two layers). Damped, the second mode keeps the mean
  // state's low-level contrast (lowShearMs: the warm-advection veering) and its response to the systems, not its own
  // eddies.
  secondModeDampingDays: null
});

// Eigenvalues and eigenvectors (columns) of a symmetric 3x3 matrix (cyclic Jacobi).
function symmetricEigen(a) {
  const m = a.map(r => [...r]), v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0;
    for (let p = 0; p < 3; p++) for (let q = p + 1; q < 3; q++) off += m[p][q] ** 2;
    if (off < 1e-60) break;
    for (let p = 0; p < 3; p++) for (let q = p + 1; q < 3; q++) {
      if (Math.abs(m[p][q]) < 1e-300) continue;
      const theta = (m[q][q] - m[p][p]) / (2 * m[p][q]), t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < 3; k++) { const mkp = m[k][p], mkq = m[k][q]; m[k][p] = c * mkp - s * mkq; m[k][q] = s * mkp + c * mkq; }
      for (let k = 0; k < 3; k++) { const mpk = m[p][k], mqk = m[q][k]; m[p][k] = c * mpk - s * mqk; m[q][k] = s * mpk + c * mqk; }
      for (let k = 0; k < 3; k++) { const vkp = v[k][p], vkq = v[k][q]; v[k][p] = c * vkp - s * vkq; v[k][q] = s * vkp + c * vkq; }
    }
  }
  const order = [0, 1, 2].sort((x, y) => m[x][x] - m[y][y]);
  return { values: order.map(i => m[i][i]), vectors: order.map(i => [v[0][i], v[1][i], v[2][i]]) };
}

export class ThreeLayerModel extends QuasiGeostrophicModel {
  constructor(options = {}) {
    super({ ...THREE_LAYER_DEFAULTS, ...options });
  }

  // (q2 is unused here: the old lower layer's potential vorticity is the middle and bottom layers'. A perturbation of the
  // lower troposphere moves both alike.)
  get stateKeys() { return ['q1', 'qm', 'qb', 'psi1', 'psi2', 'psim', 'psib', 'moisture', 'surfaceTheta', 'surfaceMoisture']; }
  get perturbationGroups() { return [[this.q1], [this.qm, this.qb]]; }

  // The couplings and vertical modes from the layer shares and the two radii.
  buildModes() {
    const p = this.params, [H1, H2, H3] = p.layerShares, F = 1 / (p.deformationRadiusKm * 1000) ** 2;
    const l1 = 2 * F, l2 = 1 / (p.secondRadiusKm * 1000) ** 2;
    // Eigenvalues of M = D^-1 S: lambda1 + lambda2 = A a + B b, lambda1 lambda2 = A B c.
    const a = 1 / H1 + 1 / H2, b = 1 / H2 + 1 / H3, c = 1 / (H1 * H2) + 1 / (H1 * H3) + 1 / (H2 * H3), S = l1 + l2, P = l1 * l2;
    const disc = S * S * c * c - 4 * b * c * a * P;
    // (not every pair of radii fits three layers of these shares: with 0.5/0.2/0.3 the second must be under about a
    // third of the first's effective radius, 400 km / sqrt 2 / 2.2, about 129 km)
    if (disc < 0) throw new Error(`three-layer model: secondRadiusKm ${p.secondRadiusKm} is too large for layer shares ${p.layerShares.join('/')}`);
    const B = (S * c + Math.sqrt(disc)) / (2 * b * c), A = (S - b * B) / a;
    if (!(A > 0 && B > 0)) throw new Error(`three-layer model: no stable stratification for radii ${p.deformationRadiusKm} and ${p.secondRadiusKm} km`);
    Object.assign(this, { H: [H1, H2, H3], A, B, F1: A / H1, F2a: A / H2, F2b: B / H2, F3: B / H3 });
    const r = this.H.map(Math.sqrt), sym = [[A / (r[0] * r[0]), -A / (r[0] * r[1]), 0], [-A / (r[1] * r[0]), (A + B) / (r[1] * r[1]), -B / (r[1] * r[2])], [0, -B / (r[2] * r[1]), B / (r[2] * r[2])]];
    const { values, vectors } = symmetricEigen(sym);
    // psi = sum_m e_m phi_m with e_m = D^-1/2 w_m; q_m = w_m . D^1/2 q.
    this.modeValues = [0, values[1], values[2]];
    this.modeShapes = vectors.map(w => w.map((x, i) => x / r[i]));
    this.modeProjections = vectors.map(w => w.map((x, i) => x * r[i]));
    this.lowerWeights = [H2 / (H2 + H3), H3 / (H2 + H3)];
  }

  // (minus the second northward derivative of a jet of amplitude amp at row j's latitude)
  bendOf(amp, northM) {
    if (this.jetKappa) return -amp * this.jetCurvature(northM);
    const K = 2 * Math.PI / this.lengthY; return K * K * amp * this.jetShape(northM);
  }
  lowShearAt(northM) { const p = this.params; return (p.lowShearMs ?? 0) + (p.lowShearJetMs ?? 0) * this.jetShape(northM); }

  buildMeanState() {
    super.buildMeanState();   // upperMean, lowerMean (the old lower layer: layers 2-3's mass-weighted mean), jet tables
    this.buildModes();
    const { ny } = this, p = this.params, [a1, a2] = this.jetAmplitudes(), [w2, w3] = this.lowerWeights;
    this.middleMean ??= new Float64Array(ny); this.bottomMean ??= new Float64Array(ny);
    this.gradientTop ??= new Float64Array(ny); this.gradientMiddle ??= new Float64Array(ny); this.gradientBottom ??= new Float64Array(ny);
    for (let j = 0; j < ny; j++) {
      const y = this.y(j), delta = this.lowShearAt(y), deltaJet = p.lowShearJetMs ?? 0;
      const U1 = this.upperMean[j], U2 = this.lowerMean[j] + w3 * delta, U3 = this.lowerMean[j] - w2 * delta;
      this.middleMean[j] = U2; this.bottomMean[j] = U3;
      this.gradientTop[j] = p.beta + this.bendOf(a1, y) + this.F1 * (U1 - U2);
      this.gradientMiddle[j] = p.beta + this.bendOf(a2 + w3 * deltaJet, y) - this.F2a * (U1 - U2) + this.F2b * (U2 - U3);
      this.gradientBottom[j] = p.beta + this.bendOf(a2 - w2 * deltaJet, y) - this.F3 * (U2 - U3);
    }
  }

  // The mean state's streamfunction of the middle and bottom layers at a distance north (the old lower layer's, shifted by
  // the low-level shear's share).
  meanLayerStreamfunctions(northM) {
    const p = this.params, [s1, sL] = this.meanStreamfunction(northM), [w2, w3] = this.lowerWeights;
    const K = 2 * Math.PI / this.lengthY, jetPart = this.jetKappa ? this.jetIntegral(northM) : Math.sin(K * (northM - this.lengthY / 2)) / K;
    const shearPart = -(p.lowShearMs ?? 0) * northM - (p.lowShearJetMs ?? 0) * jetPart;
    return [s1, sL + w3 * shearPart, sL - w2 * shearPart];
  }

  reset(seed = 1) {
    const n = this.nx * this.ny;
    this.qm ??= new Float64Array(n); this.qb ??= new Float64Array(n); this.psim ??= new Float64Array(n); this.psib ??= new Float64Array(n);
    this.scratch ??= Array.from({ length: 6 }, () => new Float64Array(n));
    const random = mulberry32(Number(seed) >>> 0);
    for (let k = 0; k < n; k++) { const noise = this.params.initialNoise * (random() - 0.5); this.q1[k] = noise; this.qm[k] = -noise; this.qb[k] = -noise; }
    this.moisture.fill(0); this.rain.fill(0); this.ascentCooling.fill(0); this.surfaceTheta.fill(0); this.surfaceMoisture.fill(0);
    this.time = 0; this.history = [];
    this.invert();
  }

  invert() {
    const n = this.q1.length, [c0, c1, c2, f0, f1, f2] = this.scratch, P = this.modeProjections, E = this.modeShapes, layers = [this.q1, this.qm, this.qb];
    const coeffs = [c0, c1, c2];
    for (let m = 0; m < 3; m++) { const w = P[m], out = coeffs[m]; for (let k = 0; k < n; k++) out[k] = w[0] * layers[0][k] + w[1] * layers[1][k] + w[2] * layers[2][k]; }
    this.solve(c0, 0, f0); this.solve(c1, this.modeValues[1], f1); this.solve(c2, this.modeValues[2], f2);
    let level = 0;
    for (let k = 0; k < n; k++) level += f0[k] / n;
    const [w2, w3] = this.lowerWeights;
    for (let k = 0; k < n; k++) {
      const b = f0[k] - level;
      this.psi1[k] = E[0][0] * b + E[1][0] * f1[k] + E[2][0] * f2[k];
      this.psim[k] = E[0][1] * b + E[1][1] * f1[k] + E[2][1] * f2[k];
      this.psib[k] = E[0][2] * b + E[1][2] * f1[k] + E[2][2] * f2[k];
      this.psi2[k] = w2 * this.psim[k] + w3 * this.psib[k];   // (the old lower layer)
    }
  }

  tendencies() {
    const { nx, ny, d, params: p, psi1, psim, psib, psi2, q1, qm, qb } = this, n = nx * ny, { east, west, north, south } = this.neighbours();
    const t1 = new Float64Array(n), tm = new Float64Array(n), tb = new Float64Array(n);
    const [, , , , j1, jm, lap, lap2] = this.work, jb = this.jbWork ??= new Float64Array(n);
    this.jacobian(psi1, q1, j1); this.jacobian(psim, qm, jm); this.jacobian(psib, qb, jb);
    const [w2, w3] = this.lowerWeights, dragScale = (w2 + w3) / w3;
    const drag = 1 / (p.dragDays * DAY), half = 1 / (2 * d), reference = p.dragReferenceMs;
    const relaxA = 1 / (p.thermalRelaxationDays * DAY), relaxB = 1 / ((p.lowerRelaxationDays ?? p.thermalRelaxationDays) * DAY);
    const vorticityB = this.laplacian(psib, lap);
    for (let j = 0; j < ny; j++) {
      const row = j * nx, jn = north[j], js = south[j], U1 = this.upperMean[j], U2 = this.middleMean[j], U3 = this.bottomMean[j];
      const g1 = this.gradientTop[j], g2 = this.gradientMiddle[j], g3 = this.gradientBottom[j];
      for (let i = 0; i < nx; i++) {
        const k = row + i, e = row + east[i], w = row + west[i];
        const coolA = relaxA * (psi1[k] - psim[k]), coolB = relaxB * (psim[k] - psib[k]);
        t1[k] = this.F1 * coolA - j1[k] - U1 * (q1[e] - q1[w]) * half - g1 * (psi1[e] - psi1[w]) * half;
        tm[k] = -this.F2a * coolA + this.F2b * coolB - jm[k] - U2 * (qm[e] - qm[w]) * half - g2 * (psim[e] - psim[w]) * half;
        const u3 = -(psib[jn + i] - psib[js + i]) * half, v3 = (psib[e] - psib[w]) * half;
        const friction = dragScale * drag * (1 + Math.hypot(u3, v3) / reference);
        tb[k] = -this.F3 * coolB - jb[k] - U3 * (qb[e] - qb[w]) * half - g3 * (psib[e] - psib[w]) * half - friction * vorticityB[k];
      }
    }
    if (p.secondModeDampingDays > 0) {
      const rate = 1 / (p.secondModeDampingDays * DAY), [a0, a1, a2] = this.modeProjections[2], [e0, e1, e2] = this.modeShapes[2];
      for (let k = 0; k < n; k++) { const second = (a0 * q1[k] + a1 * qm[k] + a2 * qb[k]) * rate; t1[k] -= e0 * second; tm[k] -= e1 * second; tb[k] -= e2 * second; }
    }
    const nu = d ** 4 / (64 * p.dampingHours * 3600);
    for (const [q, t] of [[q1, t1], [qm, tm], [qb, tb]]) {
      this.laplacian(q, lap); this.laplacian(lap, lap2);
      for (let k = 0; k < n; k++) t[k] -= nu * lap2[k];
    }
    // Air near the ground and its moisture, carried by the bottom layer's flow.
    const carried = (field, gradient, relaxDays) => {
      const out = new Float64Array(n), adv = this.jacobian(psib, field, lap), relax = 1 / (relaxDays * DAY);
      for (let j = 0; j < ny; j++) for (let i = 0, row = j * nx; i < nx; i++) {
        const k = row + i, e = row + east[i], w = row + west[i], v3 = (psib[e] - psib[w]) * half;
        out[k] = -adv[k] - this.bottomMean[j] * (field[e] - field[w]) * half + v3 * gradient - field[k] * relax;
      }
      this.laplacian(field, lap); this.laplacian(lap, lap2);
      for (let k = 0; k < n; k++) out[k] -= nu * lap2[k];
      return out;
    };
    const ts = carried(this.surfaceTheta, p.surfaceGradientKPer1000Km / 1e6, p.surfaceRelaxationDays);
    const tq = carried(this.surfaceMoisture, p.surfaceMoistureGradientGkgPer1000Km / 1e6, p.surfaceMoistureRelaxationDays);
    const heat = this.heatTendency ??= new Float64Array(n);
    heat.fill(0);
    if (!(p.latentHeatShare > 0)) return [t1, tm, tb, null, ts, tq];
    // Moisture in the bottom layer; it condenses against the 250-750 mb layer's warmth (psi1 - psi2) as before.
    const tmo = new Float64Array(n), m = this.moisture, jmo = this.jacobian(psib, m, lap);
    const a = this.saturationSlope(), deficit = (1 - p.meanHumidity) * p.saturationGkg;
    const kelvin = this.kelvinPerThickness(), toThickness = 2.5 * p.latentHeatShare / kelvin;
    const condensationSeconds = p.condensationHours * 3600, evaporationSeconds = p.evaporationDays * DAY;
    for (let j = 0; j < ny; j++) for (let i = 0, row = j * nx; i < nx; i++) {
      const k = row + i, e = row + east[i], w = row + west[i];
      const v3 = (psib[e] - psib[w]) * half, temperature = kelvin * (psi1[k] - psi2[k]), meanGradient = p.meanHumidity * a * this.meanTemperatureGradient(this.y(j));
      const condensation = Math.max(0, m[k] - a * temperature - deficit) / condensationSeconds;
      tmo[k] = -jmo[k] - this.bottomMean[j] * (m[e] - m[w]) * half - v3 * meanGradient - m[k] / evaporationSeconds - condensation;
      heat[k] = toThickness * condensation;
    }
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
    // The heat thickens the upper interface (as the two-layer model's one) and, with latentHeatLowerShare, the lower.
    // Its weight is the old model's on the mass-weighted lower layer: F heat = A heat / (H2 + H3).
    const lowerShare = p.latentHeatLowerShare ?? 0;
    for (let k = 0; k < n; k++) {
      heat[k] -= meanHeat;
      const ha = (1 - lowerShare) * heat[k], hb = lowerShare * heat[k];
      t1[k] -= this.F1 * ha; tm[k] += this.F2a * ha - this.F2b * hb; tb[k] += this.F3 * hb;
    }
    this.laplacian(m, lap); this.laplacian(lap, lap2);
    for (let k = 0; k < n; k++) tmo[k] -= nu * lap2[k];
    return [t1, tm, tb, tmo, ts, tq];
  }

  step() {
    const dt = this.params.timeStepSeconds, now = this.tendencies(), h = this.history, n = this.q1.length;
    const c = h.length >= 2 ? [23 / 12, -16 / 12, 5 / 12] : h.length === 1 ? [1.5, -0.5, 0] : [1, 0, 0];
    const before = this.thicknessBefore ??= new Float64Array(n);
    for (let k = 0; k < n; k++) before[k] = this.psi1[k] - this.psi2[k];
    const state = [this.q1, this.qm, this.qb, this.moisture, this.surfaceTheta, this.surfaceMoisture];
    for (let layer = 0; layer < now.length; layer++) {
      const q = state[layer], t0 = now[layer], t1 = h[0]?.[layer], t2 = h[1]?.[layer];
      if (!t0) continue;
      for (let k = 0; k < n; k++) q[k] += dt * (c[0] * t0[k] + (t1 ? c[1] * t1[k] : 0) + (t2 ? c[2] * t2[k] : 0));
    }
    this.history = [now, h[0]].filter(Boolean);
    this.time += dt;
    // The column's domain-mean potential vorticity carries no wind and cannot be inverted (the barotropic mode's mean is
    // set to zero); the drag, varying from place to place, makes some. It is taken out of every layer alike.
    const [H1, H2, H3] = this.H;
    let level = 0;
    for (let k = 0; k < n; k++) level += (H1 * this.q1[k] + H2 * this.qm[k] + H3 * this.qb[k]) / n;
    if (level) for (let k = 0; k < n; k++) { this.q1[k] -= level; this.qm[k] -= level; this.qb[k] -= level; }
    this.invert();
    this.accumulateAscent(before, dt);
  }

  fieldsAt(i, j) {
    const fields = super.fieldsAt(i, j), d = this.d, row = ((j % this.ny) + this.ny) % this.ny;
    const wind = (psi, mean) => ({ u: mean - (psi[this.index(i, j + 1)] - psi[this.index(i, j - 1)]) / (2 * d), v: (psi[this.index(i + 1, j)] - psi[this.index(i - 1, j)]) / (2 * d) });
    return { ...fields, middleWind: wind(this.psim, this.middleMean[row]), bottomWind: wind(this.psib, this.bottomMean[row]) };
  }
}
