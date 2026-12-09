import assert from 'node:assert/strict';
import { ThreeLayerModel } from '../js/atmosphere/ThreeLayerModel.js';
import { QuasiGeostrophicModel } from '../js/atmosphere/QuasiGeostrophicModel.js';
import { createLargeScaleModel } from '../js/atmosphere/largeScaleModel.js';

// The three-layer model (docs/THREE-LAYER-DESIGN.md). Its climate against the two-layer model's is measured by
// tools/engine/outer-fingerprint.mjs (gates 0-1), not here: these are the quick checks of its construction.
const small = { nx: 64, ny: 32, initialNoise: 4e-4 };

// --- The first baroclinic mode is the two-layer model's (the same systems) and the second has its own radius.
{
  const model = new ThreeLayerModel({ ...small, secondRadiusKm: 100 }), F = 1 / (model.params.deformationRadiusKm * 1000) ** 2;
  assert.ok(Math.abs(model.modeValues[1] / (2 * F) - 1) < 1e-9, `first mode's eigenvalue 2F (${model.modeValues[1] / (2 * F)})`);
  assert.ok(Math.abs(model.modeValues[2] * 1e10 - 1) < 1e-9, 'second mode at 1/secondRadiusKm^2');
  // the modes are those of M: M e = lambda e
  const M = [[model.F1, -model.F1, 0], [-model.F2a, model.F2a + model.F2b, -model.F2b], [0, -model.F3, model.F3]];
  for (let m = 0; m < 3; m++) for (let i = 0; i < 3; i++) {
    const Me = M[i].reduce((s, x, j) => s + x * model.modeShapes[m][j], 0);
    assert.ok(Math.abs(Me - model.modeValues[m] * model.modeShapes[m][i]) < 1e-20 + 1e-9 * Math.abs(model.modeValues[2]), `mode ${m} is an eigenvector`);
  }
  assert.throws(() => new ThreeLayerModel({ ...small, secondRadiusKm: 300 }), /too large/, 'a second radius that three layers cannot hold is refused');
}

// --- The inversion is exact: the Laplacian and stretching of the streamfunctions give back each layer's PV.
{
  const model = new ThreeLayerModel({ ...small, seed: 3, secondRadiusKm: 100, lowShearMs: 4 });
  model.advance(2 * 86400);
  const n = model.q1.length, lap = a => model.laplacian(a, new Float64Array(n));
  const l1 = lap(model.psi1), lm = lap(model.psim), lb = lap(model.psib);
  let worst = 0, scale = 0;
  for (let k = 0; k < n; k++) {
    const q1 = l1[k] + model.F1 * (model.psim[k] - model.psi1[k]), qm = lm[k] + model.F2a * (model.psi1[k] - model.psim[k]) + model.F2b * (model.psib[k] - model.psim[k]), qb = lb[k] + model.F3 * (model.psim[k] - model.psib[k]);
    // (the barotropic mode's domain mean is set to zero, which shifts each q by the same constant times the stretching's
    // row sum: zero for every layer)
    worst = Math.max(worst, Math.abs(q1 - model.q1[k]), Math.abs(qm - model.qm[k]), Math.abs(qb - model.qb[k]));
    scale = Math.max(scale, Math.abs(model.q1[k]), Math.abs(model.qb[k]));
  }
  // (the solver's own accuracy on fields two days from noise: the two-layer model's is of the same order on such fields)
  assert.ok(worst < 1e-3 * scale, `inversion exact (worst ${worst.toExponential(2)} against ${scale.toExponential(2)})`);
  // the two-layer model's lower layer is the middle and bottom layers' mass-weighted mean
  const [w2, w3] = model.lowerWeights;
  for (let k = 0; k < n; k += 97) assert.ok(Math.abs(model.psi2[k] - (w2 * model.psim[k] + w3 * model.psib[k])) < 1e-6 * Math.abs(model.psi2[k]) + 1e-3, 'psi2 is the lower layers\' mean');
}

// --- Reduction: with a stiff lower interface and no low-level shear the middle and bottom layers move as one.
{
  const model = new ThreeLayerModel({ ...small, seed: 4, secondRadiusKm: 20 });
  model.advance(6 * 86400);
  let apart = 0, size = 0;
  for (let k = 0; k < model.psim.length; k++) { apart += (model.psim[k] - model.psib[k]) ** 2; size += (model.psi1[k] - model.psi2[k]) ** 2; }
  assert.ok(Math.sqrt(apart / size) < 0.1, `stiff: the lower layers move together (${Math.sqrt(apart / size).toFixed(3)} of the thickness)`);
  const f = model.fieldsAt(10, 16);
  assert.ok(f.middleWind && f.bottomWind && Number.isFinite(f.bottomWind.v), 'fieldsAt gives the middle and bottom winds');
}

// --- With a low-level contrast the wind veers with height through the lower layers where warm air is carried north.
{
  const calm = new ThreeLayerModel({ nx: 64, ny: 32, initialNoise: 0, secondRadiusKm: 100, lowShearMs: 4 }), f = calm.fieldsAt(10, 16);
  assert.ok(Math.abs(f.middleWind.u - f.bottomWind.u - 4) < 1e-9, 'the mean state carries lowShearMs between the bottom and middle layers');
  assert.ok(Math.abs(calm.lowerWeights[0] * f.middleWind.u + calm.lowerWeights[1] * f.bottomWind.u - f.lowerWind.u) < 1e-9, '...about the two-layer model\'s lower wind');
}

// --- The factory and the copies: a copy carries every layer and steps on as the original does.
{
  assert.ok(createLargeScaleModel({ ...small }) instanceof QuasiGeostrophicModel && !(createLargeScaleModel({ ...small }) instanceof ThreeLayerModel), 'two layers by default');
  const model = createLargeScaleModel({ ...small, layers: 3, seed: 2, secondRadiusKm: 100, lowShearMs: 4 });
  assert.ok(model instanceof ThreeLayerModel, 'layers: 3 gives the three-layer model');
  model.advance(86400);
  const copy = new model.constructor(model.params);
  for (const key of model.stateKeys) copy[key].set(model[key]);
  copy.time = model.time; copy.history = model.history;
  model.advance(6 * 3600); copy.advance(6 * 3600);
  for (const key of ['psi1', 'psim', 'psib']) assert.deepEqual(Array.from(copy[key]), Array.from(model[key]), `the copy steps on as the original (${key})`);
}
console.log('three-layer model: ok');
