// The large-scale model for a set of settings: the three-layer one (ThreeLayerModel.js) when layers is 3, the two-layer
// one otherwise (docs/THREE-LAYER-DESIGN.md). Everything that builds or copies the model comes through here.
import { QuasiGeostrophicModel } from './QuasiGeostrophicModel.js';
import { ThreeLayerModel } from './ThreeLayerModel.js';

export function createLargeScaleModel(params = {}) { return params.layers === 3 ? new ThreeLayerModel(params) : new QuasiGeostrophicModel(params); }
