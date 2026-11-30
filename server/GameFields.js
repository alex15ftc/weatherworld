// The mesoanalysis fields and the short range model as the game draws them (the weather screen's Analysis and
// Models layers: roblox/Client/Modules/Products/Layers/Analysis.luau and Models.luau). The engine decides every
// number, colour, line and sentence here; the game projects and draws. A field goes as one byte a cell of its map
// grid with the 256 colours those bytes stand for (`lut`), the range the bytes span (`lo`, `hi`: byte b in 1-254
// reads lo + (b - 1) * (hi - lo) / 253; 0 is clear, below the field's first colour), and its contour lines in map
// miles. Each field of the questions (js/forecast/fieldQuestions.js) carries its question and the sentence that
// answers it, as the website's ingredients map shows them.
//
//   analysis.index                        the fields on offer (questions first), and the analysis hours kept
//   analysis.<key>                        a field of the newest analysis (asked for, kept while asked)
//   analysis.<key>.h<seconds>             the same field at an earlier kept hour (never changes)
//   model.short                           the short range model's runs: the newest's hours and products
//   model.short.<init>.<key>.f<hour>      a run's field at a forecast hour; key `refl`: its simulated composite
//                                         reflectivity on the model's 3 km grid, byte = dBZ x 2 (never changes once
//                                         the hour is made)
//   model.long                            the long range model (7 days, from 06Z, every 3 hours, no storms): the
//                                         newest run's frames and products
//   model.long.<init>.<key>.f<hour>       a long range frame's field, worked out from the run's kept soundings of
//                                         every cell (soundingColumns.js) the way the live world's fields are
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { contourRings, cutCorners } from '../js/forecast/contourShapes.js';
import { FIELD_QUESTIONS, questionOf } from '../js/forecast/fieldQuestions.js';
import { ringsToMiles } from './GameProducts.js';
import { MESOANALYSIS_PARAMETERS } from './mesoanalysisParameters.js';
import { cellOf } from '../js/forecast/soundingColumns.js';
import { buildSounding } from '../js/sounding.js';

const KM_PER_MILE = 1.609344;
export const GAME_FIELDS = Object.freeze({
  version: 1,
  contour: { cuts: 2, toleranceMiles: 0.4, decimals: 1 },
  // The short range model's storm products (from its storms, not its fields), first in the Models page's list;
  // every field of the run follows them, the questions' fields first (js/forecast/fieldQuestions.js).
  stormProducts: [
    { key: 'refl', group: 'Storms', label: 'Forecast radar (simulated composite reflectivity)', short: 'Radar', unit: 'dBZ', why: 'The reflectivity the model expects. Red and purple cores are the strongest storms.' },
    { key: 'uh1', group: 'Storms', label: 'Rotating storms, last hour (updraft helicity tracks)', short: 'Rotation', unit: 'm²/s²', why: 'The paths of rotating updrafts in the hour before, coloured by how hard they spin. 100+ is a strong mesocyclone.' },
    { key: 'torTracks', group: 'Storms', label: 'Tornado tracks so far in the run', short: 'Tornadoes', unit: 'EF', why: 'Every tornado the run has made up to this hour, coloured by its rating.' }
  ],
  // Updraft helicity's and tornado ratings' colours (the model page's, js/pages/modelPage.js UH and EF).
  uh: [[25, '#9cc8a0'], [50, '#3f9a5a'], [75, '#f2d21b'], [100, '#f28c1b'], [150, '#e8261c'], [200, '#b4135e'], [300, '#8a2be2'], [400, '#e6e0ff']],
  ef: ['#9cc8ff', '#5fd35f', '#f2d21b', '#f28c1b', '#e8261c', '#d633d6'],
  // The simulated reflectivity's colours (the model page's, js/pages/modelPage.js REFL): dBZ and colour.
  refl: [[15, '#0300f4'], [20, '#02fd02'], [25, '#01c501'], [30, '#008e00'], [35, '#fdf802'], [40, '#e5bc00'], [45, '#fd9500'], [50, '#fd0000'], [55, '#d40000'], [60, '#bc0000'], [65, '#f800fd'], [70, '#9854c6'], [75, '#fdfdfd']]
});
export const ANALYSIS_ID = /^analysis\.([A-Za-z0-9]+)(?:\.h(\d+))?$/;
export const MODEL_ID = /^model\.(short|long|ensemble)\.(\d+)\.([A-Za-z0-9]+)\.f(\d+)$/;

// A run's fields as the Models page lists them: the questions' fields first (with their question), then every other
// field by group, as the website's model page and ingredients map list them.
function offeredFields(parameters) {
  const asked = FIELD_QUESTIONS.map(q => parameters.find(p => p.key === q.key)).filter(Boolean);
  const rest = parameters.filter(p => !asked.includes(p));
  return [...asked, ...rest].map(p => { const q = questionOf(p.key); return { key: p.key, group: p.group, label: p.label, short: q?.short ?? p.label, unit: p.unit ?? '', ...(q ? { ask: q.ask, why: q.why } : {}) }; });
}
export const isFieldId = id => ANALYSIS_ID.test(id) && id !== 'analysis.index' || MODEL_ID.test(id);

const pack = bytes => zlib.zstdCompressSync(bytes).toString('base64');
export const hashOf = text => crypto.createHash('sha1').update(text).digest('base64url').slice(0, 12);

// A field's colour at a value, as the website's map shades it (surfaceAnalysisPage.js colourAt): [r, g, b, alpha 0-1].
function colourAt(shade, below, value) {
  if (value <= shade[0][0]) return below ? shade[0].slice(1) : [shade[0][1], shade[0][2], shade[0][3], 0];
  for (let i = 1; i < shade.length; i++) if (value <= shade[i][0]) { const a = shade[i - 1], b = shade[i], t = (value - a[0]) / (b[0] - a[0]); return [1, 2, 3, 4].map(c => a[c] + (b[c] - a[c]) * t); }
  return shade.at(-1).slice(1);
}

// The bytes, colours and range of a field's values (parameter: its levels, shade, decimals).
export function encodeField(values, parameter) {
  const shade = parameter.shade, below = Boolean(parameter.shadeBelowFirst);
  const levels = parameter.levels ?? [];
  const lo = Math.min(shade[0][0], levels[0] ?? Infinity), hi = Math.max(shade.at(-1)[0], levels.at(-1) ?? -Infinity);
  const bytes = new Uint8Array(values.length);
  for (let i = 0; i < values.length; i++) {
    const v = Number(values[i]);
    if (!Number.isFinite(v) || (!below && v < lo)) continue;
    bytes[i] = 1 + Math.round(Math.max(0, Math.min(1, (v - lo) / (hi - lo))) * 253);
  }
  const lut = [0, 0, 0, 0];
  for (let b = 1; b < 256; b++) { const [r, g, bl, a] = colourAt(shade, below, lo + (Math.min(b, 254) - 1) * (hi - lo) / 253); lut.push(Math.round(r), Math.round(g), Math.round(bl), Math.round(a * 255)); }
  return { lo, hi, data: pack(bytes), lut };
}

// Contour lines of a field on the map's cells (one ring list a level), in map miles, simplified to within
// GAME_FIELDS.contour.toleranceMiles (GameProducts ringsToMiles).
function contours(values, width, height, levels, mapMiles) {
  const { cuts, toleranceMiles, decimals } = GAME_FIELDS.contour;
  return levels.map(level => {
    const rings = contourRings(values, width, height, level, { smoothing: 1 }).map(ring => { let p = ring; for (let k = 0; k < cuts; k++) p = cutCorners(p); return p; });
    return { level, rings: ringsToMiles(rings, mapMiles, { toleranceMiles, decimals }) };
  }).filter(c => c.rings.length);
}

// What every field product says about itself.
function fieldHead(parameter) {
  const q = questionOf(parameter.key);
  return { key: parameter.key, label: parameter.label, group: parameter.group, unit: parameter.unit ?? '', decimals: parameter.decimals ?? 0, levels: parameter.levels ?? [], ...(q ? { ask: q.ask, short: q.short, why: q.why } : {}) };
}

// A mesoanalysis field of one analysis hour (SurfaceAnalysisRuntime.parameter), on the map's 10-mile cells.
export function gameAnalysisField(field, { width, height, mapMiles, id }) {
  return {
    v: GAME_FIELDS.version, id, kind: 'field-grid', source: 'analysis', ...fieldHead(field), validHourUtc: field.frameHour,
    width, height, cellMiles: mapMiles / width, ...encodeField(field.values, field), contours: contours(field.values, width, height, field.levels ?? [], mapMiles)
  };
}

// The fields on offer: the questions first, then every other field by group; the analysis hours kept.
export function gameAnalysisIndex(parameters, frames) {
  const asked = FIELD_QUESTIONS.filter(q => parameters.some(p => p.key === q.key));
  return {
    v: GAME_FIELDS.version, id: 'analysis.index', kind: 'field-index',
    questions: asked.map(q => ({ key: q.key, ask: q.ask, short: q.short, why: q.why, label: parameters.find(p => p.key === q.key).label })),
    fields: parameters.map(p => ({ key: p.key, group: p.group, label: p.label, unit: p.unit ?? '' })),
    hours: frames
  };
}

// The short range model: its newest usable run and what it offers (ShortRangeRuntime.meta).
// list: the runs the server holds (ShortRangeRuntime list()), offered newest first so a player can pick an older one
// (its fields are asked for by its own init hour, model.short.<init>.<key>.f<h>).
export function gameModelIndex(meta, list = null) {
  if (!meta) return { v: GAME_FIELDS.version, id: 'model.short', kind: 'model-index', model: 'short', status: 'none' };
  const offered = [...GAME_FIELDS.stormProducts, ...offeredFields(meta.parameters ?? [])];
  return {
    v: GAME_FIELDS.version, id: 'model.short', kind: 'model-index', model: 'short', status: meta.partial ? 'running' : 'ready',
    initHourUtc: meta.initHourUtc, hours: meta.hours, readyHours: meta.readyHours, shareHours: meta.shareHours ?? 0,
    products: offered,
    runs: (list?.runs ?? []).filter(r => !r.failed && (r.readyHours ?? 0) > 0).reverse()
      .map(r => ({ initHourUtc: r.initHourUtc, hours: r.hours, status: r.partial ? 'running' : 'ready', readyHours: r.readyHours })),
    note: 'The first hours come out as they really will. After that it is one possible outcome: good for where storms will be, not for which storm makes a tornado.'
  };
}

// A long range frame's fields, from its kept columns: one sounding a cell (js/sounding.js buildSounding), read as the
// live world's fields are (server/mesoanalysisParameters.js): every field a sounding and its column can give (not the
// clouds, cold pools, convergence, upslope or where storms start, which need the whole world). Worked out once a
// frame, for all of its fields.
const FT_PER_M = 3.28084;
const LONG_READ = {
  temperature: (_s, c) => c.surface.temperature, dewpoint: (_s, c) => c.surface.dewpoint, terrain: (_s, c) => c.terrain.elevationM * FT_PER_M,
  mlcape: s => s.params.mlcape, sbcape: s => s.params.sbcape, mucape: s => s.params.mucape, cape03: s => s.params.cape03,
  mlcin: s => Math.min(500, Math.abs(s.params.mlcin ?? 0)), lcl: s => s.params.lclAglM ?? s.params.parcels?.mixedLayer?.lclAglM,
  lapse700500: s => s.params.lapseRate700500, lapse03: s => s.params.lapseRate03km, cap: (_s, c) => c.levels[700].temperature,
  shear06: s => s.params.shear06, shear01: s => s.params.shear01, srh01: s => s.params.srh01, srh03: s => s.params.srh03,
  stp: s => s.params.stp ?? 0, vtp: s => s.params.vtp ?? 0, scp: s => s.params.scp ?? 0,
  wind850: (_s, c) => c.levels[850].windSpeed, wind700: (_s, c) => c.levels[700].windSpeed, wind500: (_s, c) => c.levels[500].windSpeed, wind250: (_s, c) => c.levels[250].windSpeed
};

// The long range model: its newest usable run, its frames (forecast hours every 3 h) and what it offers.
export function gameLongIndex(run) {
  if (!run?.soundings?.length) return { v: GAME_FIELDS.version, id: 'model.long', kind: 'model-index', model: 'long', status: 'none' };
  const offered = offeredFields(MESOANALYSIS_PARAMETERS.filter(p => LONG_READ[p.key]));
  return {
    v: GAME_FIELDS.version, id: 'model.long', kind: 'model-index', model: 'long', status: run.partial ? 'running' : 'ready',
    initHourUtc: run.initHourUtc, hours: run.hours, readyHours: run.partial ? run.readyHours : run.hours, shareHours: 0,
    frameHours: run.soundings.map(f => f.hour), products: offered,
    note: 'Seven days ahead with no storms in it: where the ingredients come together, not where storms will be. Systems can reach the map early or late, more so each day.'
  };
}

const longDerived = new WeakMap();
function longFrameValues(frame) {
  if (longDerived.has(frame)) return longDerived.get(frame);
  const out = Object.fromEntries(Object.keys(LONG_READ).map(k => [k, new Array(frame.width * frame.height).fill(0)]));
  for (let r = 0; r < frame.height; r++) for (let c = 0; c < frame.width; c++) {
    const cell = cellOf(frame, r, c);
    let sounding = null;
    try { sounding = buildSounding(cell); } catch { sounding = null; }
    for (const [key, read] of Object.entries(LONG_READ)) {
      const v = sounding ? Number(read(sounding, cell)) : NaN;
      out[key][r * frame.width + c] = Number.isFinite(v) ? v : 0;
    }
  }
  longDerived.set(frame, out);
  return out;
}
export function gameLongField(run, hour, key, { mapMiles, id }) {
  const frame = run.soundings?.find(f => Math.abs(f.hour - hour) < 1e-6), parameter = MESOANALYSIS_PARAMETERS.find(p => p.key === key);
  if (!frame || !parameter || !LONG_READ[key]) return null;
  const scale = 10 ** (parameter.decimals ?? 0), values = longFrameValues(frame)[key].map(v => Math.round(v * scale) / scale);
  return {
    v: GAME_FIELDS.version, id, kind: 'field-grid', source: 'model', model: 'long', ...fieldHead(parameter), initHourUtc: run.initHourUtc, forecastHour: hour, validHourUtc: run.initHourUtc + hour,
    width: frame.width, height: frame.height, cellMiles: mapMiles / frame.width, ...encodeField(values, parameter), contours: contours(values, frame.width, frame.height, parameter.levels ?? [], mapMiles)
  };
}

// A run's field at a forecast hour (ShortRangeRuntime run.fields), on the map's cells.
export function gameModelField(run, hour, key, { mapMiles, id }) {
  const frame = run.fields?.find(f => f.hour === hour), values = frame?.values[key], parameter = run.parameters?.find(p => p.key === key);
  if (!values || !parameter) return null;
  const list = Array.from(values);
  return {
    v: GAME_FIELDS.version, id, kind: 'field-grid', source: 'model', ...fieldHead(parameter), initHourUtc: run.initHourUtc, forecastHour: hour, validHourUtc: run.initHourUtc + hour,
    width: run.width, height: run.height, cellMiles: mapMiles / run.width, ...encodeField(list, parameter), contours: contours(list, run.width, run.height, parameter.levels ?? [], mapMiles)
  };
}

// A run's simulated composite reflectivity at a whole forecast hour: every storm's patch on the model's grid (the
// storms frame at that minute: ModelReflectivity.js), the strongest where they overlap; one byte a cell, dBZ x 2.
export function gameModelReflectivity(run, hour, { mapMiles, mapKm, id }) {
  const frame = run.storms?.find(f => f.minute === hour * 60);
  if (!frame?.refl) return null;
  const cellKm = frame.refl.cellKm, n = Math.ceil(mapKm / cellKm), grid = new Uint8Array(n * n);
  for (const patch of frame.refl.patches) {
    const bytes = Buffer.from(patch.data, 'base64');
    for (let j = 0; j < patch.h; j++) {
      const row = patch.j0 + j; if (row < 0 || row >= n) continue;
      for (let i = 0; i < patch.w; i++) { const col = patch.i0 + i, v = bytes[j * patch.w + i]; if (v && col >= 0 && col < n && v > grid[row * n + col]) grid[row * n + col] = v; }
    }
  }
  const steps = GAME_FIELDS.refl.map(([dbz, hex]) => [dbz * 2, [1, 3, 5].map(k => parseInt(hex.slice(k, k + 2), 16))]), lut = [];
  for (let b = 0; b < 256; b++) { let c = null; for (const [at, rgb] of steps) if (b >= at) c = rgb; lut.push(...(c ? [...c, 235] : [0, 0, 0, 0])); }
  return {
    v: GAME_FIELDS.version, id, kind: 'field-grid', source: 'model', key: 'refl', label: 'Forecast radar (simulated composite reflectivity)', short: 'Radar', unit: 'dBZ', decimals: 0,
    why: 'The reflectivity the model expects. Red and purple cores are the strongest storms.', levels: [],
    initHourUtc: run.initHourUtc, forecastHour: hour, validHourUtc: run.initHourUtc + hour,
    width: n, height: n, cellMiles: cellKm / KM_PER_MILE, bytesAre: 'dbz2', lo: 0, hi: 127.5, data: pack(grid), lut, contours: [],
    storms: (frame.list ?? []).map(s => ({ id: s.id, x: Math.round(s.x / KM_PER_MILE * 10) / 10, y: Math.round(s.y / KM_PER_MILE * 10) / 10 })).filter(s => Number.isFinite(s.x) && Number.isFinite(s.y))
  };
}

// A run's storm tracks up to a forecast hour (ShortRangeRuntime run.tracks: the 5-minute points of storms with
// updraft helicity, and of their tornadoes), as coloured segments in map miles: `uh1` the last hour's rotating
// updrafts (UH 25+), `torTracks` every tornado so far. kind "tracks": segments [x1, y1, x2, y2], each with its colour
// index into `colours`; `legend` names the colours.
export function gameModelTracks(run, hour, key, { id }) {
  const byStorm = new Map();
  for (const p of run.tracks ?? []) { if (!byStorm.has(p.id)) byStorm.set(p.id, []); byStorm.get(p.id).push(p); }
  const mi = km => Math.round(km / KM_PER_MILE * 100) / 100, to = hour * 60, from = key === 'uh1' ? to - 60 : -Infinity;
  const segments = [], colourOf = key === 'uh1' ? v => GAME_FIELDS.uh.findLastIndex(([at]) => v >= at) : v => Math.max(0, Math.min(5, v));
  const efOf = t => { const m = /\d/.exec(String(t?.ef ?? '')); return m ? Number(m[0]) : [65, 86, 111, 136, 166, 200].filter(at => (t?.mph ?? 0) >= at).length - 1; };
  for (const points of byStorm.values()) {
    points.sort((a, b) => a.minute - b.minute);
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      if (b.minute <= from || b.minute > to || b.minute - a.minute > 6) continue;
      if (key === 'uh1') {
        const k = colourOf(Math.max(a.uh, b.uh));
        if (k >= 0) segments.push({ c: k, p: [mi(a.x), mi(a.y), mi(b.x), mi(b.y)] });
      } else if (a.tornado && b.tornado) segments.push({ c: colourOf(Math.max(efOf(a.tornado), efOf(b.tornado))), p: [mi(a.tornado.x), mi(a.tornado.y), mi(b.tornado.x), mi(b.tornado.y)] });
    }
  }
  segments.sort((a, b) => a.c - b.c); // (the strongest drawn last)
  const head = GAME_FIELDS.stormProducts.find(p => p.key === key);
  const colours = key === 'uh1' ? GAME_FIELDS.uh.map(([, hex]) => hex) : GAME_FIELDS.ef;
  const legend = key === 'uh1' ? GAME_FIELDS.uh.map(([at], k) => ({ c: k, text: `${at}+ m²/s²` })) : GAME_FIELDS.ef.map((_, k) => ({ c: k, text: `EF${k}` }));
  return {
    v: GAME_FIELDS.version, id, kind: 'tracks', source: 'model', model: 'short', ...head, initHourUtc: run.initHourUtc, forecastHour: hour, validHourUtc: run.initHourUtc + hour,
    colours: colours.map(hex => [1, 3, 5].map(k => parseInt(hex.slice(k, k + 2), 16))), legend, width: key === 'uh1' ? 5 : 4, segments
  };
}

// The outlook ensemble (server/OutlookRuntime.js: the runs behind the latest outlook, full and cheap), as the
// website's Models page shows it (js/pages/modelPage.js drawEnsemble), worked out here so the game only draws:
// paintball and spaghetti as coloured marks and segments, the chances as a byte grid of the share of runs with
// the event within 25 miles (a 100-cell grid across the map, softened a little). Each whole hour since the issue.
const ENSEMBLE = Object.freeze({
  uhTrack: 75, nearKm: 25 * KM_PER_MILE, cells: 100, efLeastMph: [65, 86, 111, 136, 166, 200],
  prob: [[5, '#a8d4f5'], [10, '#4a9ff0'], [20, '#2bb673'], [30, '#e8d21b'], [40, '#f29a1b'], [50, '#e8401c'], [60, '#b81414'], [70, '#d6337f'], [80, '#9440c9'], [90, '#f2f2f2']],
  products: [
    { key: 'paint', group: 'Ensemble', label: 'Paintball: storms 40+ dBZ', short: 'Paintball', unit: '', why: 'Where each run has a storm of 40 dBZ or more at this hour, one colour a run. Where the colours crowd together, the runs agree.' },
    { key: 'uhProb4', group: 'Ensemble', label: 'Chance of a rotating storm within 25 mi, last 4 h', short: 'Rotation, 4 h', unit: '%', why: 'The share of runs with a rotating-storm track (UH 75+) within 25 miles in the 4 hours before this hour.' },
    { key: 'uhProbTotal', group: 'Ensemble', label: 'Chance of a rotating storm within 25 mi, run total', short: 'Rotation', unit: '%', why: 'The share of runs with a rotating-storm track (UH 75+) within 25 miles from the issue to this hour.' },
    { key: 'torProb', group: 'Ensemble', label: 'Chance of a tornado within 25 mi, run total', short: 'Tornado', unit: '%', why: 'The share of runs with a tornado within 25 miles from the issue to this hour.' },
    { key: 'vtpProb2', group: 'Ensemble', label: 'Chance of VTP 2+ within 25 mi, storm day', short: 'VTP 2+', unit: '%', vtp: 2, why: 'The share of full runs whose violent tornado parameter reaches 2 within 25 miles over the storm day (12Z to 12Z).' },
    { key: 'vtpProb4', group: 'Ensemble', label: 'Chance of VTP 4+ within 25 mi, storm day', short: 'VTP 4+', unit: '%', vtp: 4, why: 'The share of full runs whose violent tornado parameter reaches 4 within 25 miles over the storm day (12Z to 12Z).' },
    { key: 'spaghetti', group: 'Ensemble', label: 'Every run\'s rotating-storm tracks, run total', short: 'Spaghetti', unit: '', why: 'Each run\'s rotating-storm tracks (UH 75+) so far, one colour a run; the full runs drawn stronger.' },
    { key: 'torSpaghetti', group: 'Ensemble', label: 'Every run\'s tornado tracks by rating, run total', short: 'Tornado tracks', unit: 'EF', why: 'Each run\'s tornadoes so far, coloured by the rating each reached; faint: the rotating-storm tracks.' }
  ]
});
const hslToRgb = (h, s, l) => { const f = n => { const k = (n + h / 30) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return [f(0), f(8), f(4)]; };
const runColour = i => hslToRgb((i * 137.508) % 360, 0.85, 0.6);
const hexRgb = hex => [1, 3, 5].map(k => parseInt(hex.slice(k, k + 2), 16));

// The ensemble's index: the issue on show (the newest), the issues kept (newest first, as `runs` so the game's run
// picker lists them), what it offers.
export function gameEnsembleIndex(list, issue) {
  if (!issue) return { v: GAME_FIELDS.version, id: 'model.ensemble', kind: 'model-index', model: 'ensemble', status: list?.running ? 'running' : 'none' };
  const anyVtp = issue.runs.some(r => r.vtp?.length);
  return {
    v: GAME_FIELDS.version, id: 'model.ensemble', kind: 'model-index', model: 'ensemble', status: 'ready',
    initHourUtc: issue.issuedHourUtc, hours: issue.hours, readyHours: issue.hours, members: issue.runs.length, full: issue.runs.filter(r => r.cheap === null).length,
    products: ENSEMBLE.products.filter(p => !p.vtp || anyVtp).map(({ vtp: _, ...p }) => p),
    runs: [...(list?.issues ?? [])].reverse().map(i => ({ initHourUtc: i.issuedHourUtc, hours: i.hours, status: 'ready', readyHours: i.hours, members: i.runs })),
    note: `The ${issue.runs.length} runs behind the outlook issued then (${issue.runs.filter(r => r.cheap === null).length} full, the rest cheap). Read it for the odds, not for any one storm.`
  };
}

// Each run's storms: storm -> points in time order ({ h, x, y, dbz, uh, tor }), kept per issue.
const ensembleStorms = new WeakMap();
function stormsOf(issue) {
  if (ensembleStorms.has(issue)) return ensembleStorms.get(issue);
  const byRun = issue.runs.map(run => {
    const storms = new Map();
    for (const [h, id, x, y, dbz, uh, tor] of run.track ?? []) { if (!storms.has(id)) storms.set(id, []); storms.get(id).push({ h, x, y, dbz, uh, tor }); }
    for (const list of storms.values()) list.sort((a, b) => a.h - b.h);
    return { full: run.cheap === null, storms, vtp: run.vtp ?? null };
  });
  ensembleStorms.set(issue, byRun);
  return byRun;
}

// One ensemble product at a whole hour since the issue. mapMiles: the game map; domain: the world's grid (VTP cells).
export function gameEnsembleProduct(issue, hour, key, { mapMiles, domain, id }) {
  const spec = ENSEMBLE.products.find(p => p.key === key); if (!spec) return null;
  const byRun = stormsOf(issue), hourNow = issue.issuedHourUtc + hour, mi = km => Math.round(km / KM_PER_MILE * 10) / 10;
  const head = { v: GAME_FIELDS.version, id, source: 'model', model: 'ensemble', ...spec, initHourUtc: issue.issuedHourUtc, forecastHour: hour, validHourUtc: hourNow, members: byRun.length };
  delete head.vtp;
  if (key === 'paint' || key === 'spaghetti' || key === 'torSpaghetti') {
    const segments = [], dots = [];
    byRun.forEach((run, r) => {
      for (const points of run.storms.values()) {
        if (key === 'paint') { for (const p of points) if (p.dbz >= 40 && p.h > hourNow - 0.25 && p.h <= hourNow + 0.25) dots.push({ c: r, p: [mi(p.x), mi(p.y)], r: Math.round(4 + (p.dbz - 40) * 0.15) }); continue; }
        for (let i = 1; i < points.length; i++) {
          const a = points[i - 1], b = points[i];
          if (b.h > hourNow || b.h - a.h > 0.51) continue;
          if (key === 'spaghetti') { if (Math.min(a.uh, b.uh) >= ENSEMBLE.uhTrack) segments.push({ c: r, w: run.full ? 3 : 2, p: [mi(a.x), mi(a.y), mi(b.x), mi(b.y)] }); continue; }
          if (a.tor > 0 && b.tor > 0) { const ef = Math.max(0, ENSEMBLE.efLeastMph.filter(at => b.tor >= at).length - 1); segments.push({ c: 1 + ef, w: (run.full ? 4 : 3) + ef * 0.5, p: [mi(a.x), mi(a.y), mi(b.x), mi(b.y)] }); }
          else if (Math.min(a.uh, b.uh) >= ENSEMBLE.uhTrack) segments.push({ c: 0, w: 1.5, p: [mi(a.x), mi(a.y), mi(b.x), mi(b.y)] });
        }
      }
    });
    segments.sort((a, b) => a.c - b.c);
    const tor = key === 'torSpaghetti';
    const colours = tor ? [[70, 82, 100], ...GAME_FIELDS.ef.map(hexRgb)] : byRun.map((_, r) => runColour(r));
    const legend = tor ? [{ c: 0, text: 'Rotating storm (UH 75+)' }, ...GAME_FIELDS.ef.map((_, k) => ({ c: k + 1, text: `EF${k}` }))] : [{ c: 0, text: `One colour a run (${byRun.length} runs)` }];
    return { ...head, kind: 'tracks', colours, legend, width: 2.5, segments, dots };
  }
  // The share of runs with the event within 25 miles of each cell.
  const n = ENSEMBLE.cells, mapKm = mapMiles * KM_PER_MILE, cellKm = mapKm / n, reach = Math.ceil(ENSEMBLE.nearKm / cellKm);
  const sum = new Float32Array(n * n), hit = new Uint8Array(n * n);
  const mark = (x, y) => { const ci = Math.floor(x / cellKm), cj = Math.floor(y / cellKm); for (let j = Math.max(0, cj - reach); j <= Math.min(n - 1, cj + reach); j++) for (let i = Math.max(0, ci - reach); i <= Math.min(n - 1, ci + reach); i++) if (Math.hypot((i + 0.5) * cellKm - x, (j + 0.5) * cellKm - y) <= ENSEMBLE.nearKm) hit[j * n + i] = 1; };
  let runs = byRun;
  if (spec.vtp) {
    runs = byRun.filter(r => r.vtp?.length); if (!runs.length || !domain) return null;
    const at = Math.round(spec.vtp * 10);
    for (const run of runs) {
      hit.fill(0);
      const day = run.vtp.find(d => hourNow > d.fromHourUtc && hourNow <= d.toHourUtc) ?? (hourNow <= run.vtp[0].fromHourUtc ? run.vtp[0] : null);
      if (day) { const max = day.max; for (let k = 0; k < max.length; k++) if (max[k] >= at) mark((k % domain.columns + 0.5) * domain.cellKm, (Math.floor(k / domain.columns) + 0.5) * domain.cellKm); }
      for (let i = 0; i < hit.length; i++) sum[i] += hit[i];
    }
  } else {
    const [from, to] = key === 'uhProb4' ? [hourNow - 4, hourNow] : [issue.issuedHourUtc - 1, hourNow];
    const test = key === 'torProb' ? p => p.tor > 0 : p => p.uh >= ENSEMBLE.uhTrack;
    for (const run of runs) {
      hit.fill(0);
      for (const points of run.storms.values()) for (let i = 0; i < points.length; i++) {
        const b = points[i]; if (b.h <= from || b.h > to || !test(b)) continue;
        mark(b.x, b.y);
        const a = points[i - 1];
        if (a && b.h - a.h <= 0.51 && test(a)) { const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (cellKm * 0.8)); for (let s = 1; s < steps; s++) mark(a.x + (b.x - a.x) * s / steps, a.y + (b.y - a.y) * s / steps); }
      }
      for (let i = 0; i < hit.length; i++) sum[i] += hit[i];
    }
  }
  const bytes = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let s = 0, w = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const jj = j + dj, ii = i + di; if (jj < 0 || ii < 0 || jj >= n || ii >= n) continue; const k = di || dj ? 1 : 2; s += sum[jj * n + ii] * k; w += k; }
    const share = 100 * s / w / Math.max(1, runs.length);
    if (share >= ENSEMBLE.prob[0][0]) bytes[j * n + i] = 1 + Math.round(Math.min(1, share / 100) * 253);
  }
  const lut = [0, 0, 0, 0];
  for (let b = 1; b < 256; b++) { const v = (Math.min(b, 254) - 1) * 100 / 253; let c = null; for (const [at, hex] of ENSEMBLE.prob) if (v >= at - 1e-9) c = hexRgb(hex); lut.push(...(c ? [...c, 205] : [0, 0, 0, 0])); }
  return {
    ...head, kind: 'field-grid', decimals: 0, levels: ENSEMBLE.prob.map(([at]) => at), runsCounted: runs.length,
    width: n, height: n, cellMiles: mapMiles / n, lo: 0, hi: 100, data: pack(bytes), lut, contours: []
  };
}

// The field products, built when asked for. surface: () => the SurfaceAnalysisRuntime (attached to the live world);
// shortRange: ShortRangeRuntime (or null); mapMiles: the game map's size. A field of the newest analysis is rebuilt when the analysis moves on;
// an earlier hour's field, and a model run's hour, never change and are kept as built (a few dozen at most).
export class GameFields {
  constructor({ surface, shortRange = null, longRange = null, ensemble = null, mapMiles = 500 }) {
    this.surfaceOf = surface; this.shortRange = shortRange; this.longRange = longRange; this.ensembleOf = ensemble; this.mapMiles = mapMiles;
    this.fixed = new Map();  // id -> entry, for products that never change
    this.latest = new Map(); // analysis.<key> -> { hour, entry }
  }
  get surface() { return this.surfaceOf(); }
  entry(body) { const text = JSON.stringify(body); return { source: '', ref: null, version: hashOf(text), text }; }
  keepFixed(id, build) {
    if (this.fixed.has(id)) return this.fixed.get(id);
    const body = build(); if (!body) return null;
    const entry = this.entry(body);
    this.fixed.set(id, entry);
    while (this.fixed.size > 160) this.fixed.delete(this.fixed.keys().next().value);
    return entry;
  }
  analysisIndex() {
    const a = this.surface.analysis();
    return gameAnalysisIndex(a.parameters, a.frames);
  }
  modelIndex() { return gameModelIndex(this.shortRange?.meta() ?? null, this.shortRange?.list() ?? null); }
  longIndex() { return gameLongIndex(this.longRange?.latest() ?? null); }
  get outlooks() { return this.ensembleOf ? this.ensembleOf() : null; }
  ensembleIndex() { const o = this.outlooks; return gameEnsembleIndex(o?.ensembleList() ?? null, o?.ensemble() ?? null); }
  // (null: no such product, or not made yet)
  product(id) {
    const a = ANALYSIS_ID.exec(id);
    if (a && id !== 'analysis.index') {
      const [, key, seconds] = a, analysis = this.surface.analysis(), domain = analysis.domain;
      const shape = { width: domain.columns, height: domain.rows, mapMiles: this.mapMiles };
      if (seconds) {
        const hour = analysis.frames.find(h => Math.round(h * 3600) === Number(seconds));
        if (hour === undefined) return null;
        return this.keepFixed(id, () => { const field = this.surface.parameter(key, hour); return field ? gameAnalysisField(field, { ...shape, id }) : null; });
      }
      const field = this.surface.parameter(key);
      if (!field) return null;
      const held = this.latest.get(id);
      if (held && held.hour === field.frameHour) return held.entry;
      const frames = analysis.frames.slice(-12).map(h => ({ id: `analysis.${key}.h${Math.round(h * 3600)}`, validHourUtc: h }));
      const entry = this.entry({ ...gameAnalysisField(field, { ...shape, id }), loop: frames });
      this.latest.set(id, { hour: field.frameHour, entry });
      return entry;
    }
    const m = MODEL_ID.exec(id);
    if (m && m[1] === 'long' && this.longRange) {
      const [, , init, key, hourText] = m, run = this.longRange.run(init), hour = Number(hourText);
      if (!run || !(hour <= (run.partial ? run.readyHours ?? -1 : run.hours))) return null;
      return this.keepFixed(id, () => gameLongField(run, hour, key, { mapMiles: this.mapMiles, id }));
    }
    if (m && m[1] === 'ensemble' && this.outlooks) {
      const [, , issued, key, hourText] = m, issue = this.outlooks.ensemble(issued), hour = Number(hourText);
      if (!issue || !(hour <= issue.hours)) return null;
      const domain = this.surface.analysis()?.domain ?? null;
      return this.keepFixed(id, () => gameEnsembleProduct(issue, hour, key, { mapMiles: this.mapMiles, domain, id }));
    }
    if (m && m[1] === 'short' && this.shortRange) {
      const [, , init, key, hourText] = m, run = this.shortRange.run(init), hour = Number(hourText);
      if (!run || !(hour <= (run.partial ? run.readyHours ?? -1 : run.hours))) return null;
      const mapKm = this.mapMiles * KM_PER_MILE;
      return this.keepFixed(id, () => key === 'refl' ? gameModelReflectivity(run, hour, { mapMiles: this.mapMiles, mapKm, id })
        : key === 'uh1' || key === 'torTracks' ? gameModelTracks(run, hour, key, { id })
          : gameModelField(run, hour, key, { mapMiles: this.mapMiles, id }));
    }
    return null;
  }
}
