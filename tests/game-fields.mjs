import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { encodeField, gameAnalysisField, gameAnalysisIndex, gameModelIndex, gameModelReflectivity, gameLongIndex, gameModelTracks, gameEnsembleIndex, gameEnsembleProduct, isFieldId, GameFields } from '../server/GameFields.js';
import { COLUMN_COUNT } from '../js/forecast/soundingColumns.js';
import { FIELD_QUESTIONS } from '../js/forecast/fieldQuestions.js';

// The mesoanalysis fields and the short range model as the game draws them (server/GameFields.js): bytes that read
// back to the values within a step, the colours of the website's shading, contours in map miles, the questions'
// words, and the product ids the place asks for.
const unpack = data => [...zlib.zstdDecompressSync(Buffer.from(data, 'base64'))];
const STP = { key: 'stp', group: 'Composites', label: 'Significant tornado parameter', unit: '', decimals: 1, levels: [0.5, 1, 2, 4], shade: [[0.25, 255, 235, 150, 0], [9, 200, 40, 200, 0.75]] };

// Bytes: 0 below the first colour, 1-254 across lo..hi, read back within one step.
const values = [0, 0.3, 1, 5, 9, 12];
const e = encodeField(values, STP), bytes = unpack(e.data);
assert.equal(e.lut.length, 1024);
assert.equal(bytes[0], 0, 'below the first colour is clear');
const read = b => e.lo + (Math.min(b, 254) - 1) * (e.hi - e.lo) / 253;
for (let i = 1; i < 5; i++) assert.ok(Math.abs(read(bytes[i]) - values[i]) <= (e.hi - e.lo) / 253, `value ${values[i]} reads back`);
assert.equal(bytes[5], 254, 'above the top is held at the top');
assert.equal(e.lut[3], 0, 'byte 0 is clear');
assert.ok(e.lut[254 * 4 + 3] > 150, 'the top is nearly opaque');

// A field on a 10 x 10 map: one blob in the middle has contours, in miles inside the map.
const width = 10, height = 10, grid = Array.from({ length: 100 }, (_, i) => { const x = i % 10 - 4.5, y = Math.floor(i / 10) - 4.5; return Math.max(0, 5 - Math.hypot(x, y)); });
const field = gameAnalysisField({ ...STP, values: grid, frameHour: 18 }, { width, height, mapMiles: 500, id: 'analysis.stp' });
assert.equal(field.kind, 'field-grid'); assert.equal(field.cellMiles, 50); assert.equal(field.ask, FIELD_QUESTIONS.find(q => q.key === 'stp').ask);
assert.ok(field.contours.length >= 3, 'contours at the levels the blob reaches');
for (const c of field.contours) for (const ring of c.rings) for (const v of ring) assert.ok(v >= 0 && v <= 500, 'contours in map miles');

// The index puts the questions first, in their order.
const index = gameAnalysisIndex([{ key: 'dewpoint', group: 'Surface', label: 'Dewpoint', unit: '°F' }, { key: 'stp', group: 'Composites', label: 'STP', unit: '' }], [17, 18]);
assert.deepEqual(index.questions.map(q => q.key), FIELD_QUESTIONS.filter(q => ['stp', 'dewpoint'].includes(q.key)).map(q => q.key));
assert.deepEqual(index.hours, [17, 18]);

// The model: the index of a run being made, and an hour's reflectivity built from the storms' patches.
const meta = { partial: true, readyHours: 4, initHourUtc: 15, hours: 18, shareHours: 3, parameters: [STP] };
const modelIndex = gameModelIndex(meta);
assert.equal(modelIndex.status, 'running'); assert.equal(modelIndex.readyHours, 4); assert.equal(modelIndex.products[0].key, 'refl');
assert.ok(modelIndex.products.some(p => p.key === 'stp'));
assert.equal(gameModelIndex(null).status, 'none');
const patch = { id: 'S1', i0: 2, j0: 3, w: 2, h: 1, peak: 50, data: Buffer.from([100, 120]).toString('base64') };
const run = { initHourUtc: 15, storms: [{ minute: 120, list: [{ id: 'S1', x: 10, y: 12 }], refl: { cellKm: 3, patches: [patch] } }] };
const refl = gameModelReflectivity(run, 2, { mapMiles: 500, mapKm: 500 * 1.609344, id: 'model.short.15.refl.f2' });
const rb = unpack(refl.data), n = refl.width;
assert.equal(rb[3 * n + 2], 100); assert.equal(rb[3 * n + 3], 120); assert.equal(rb.filter(Boolean).length, 2);
assert.equal(refl.bytesAre, 'dbz2'); assert.equal(refl.validHourUtc, 17);
assert.equal(gameModelReflectivity(run, 3, { mapMiles: 500, mapKm: 804.672, id: 'x' }), null, 'an hour with no storms frame has none');

// Ids.
for (const id of ['analysis.stp', 'analysis.mlcape.h64800', 'model.short.15.refl.f2', 'model.long.6.stp.f24']) assert.ok(isFieldId(id), id);
for (const id of ['analysis.index', 'model.short', 'radar.mosaic.composite', 'model.short.15.refl']) assert.ok(!isFieldId(id), id);

// A model hour not made yet is not given; a made one is kept as built.
const fields = new GameFields({ surface: () => null, shortRange: { run: () => ({ ...run, partial: true, readyHours: 1, hours: 18 }) } });
assert.equal(fields.product('model.short.15.refl.f2'), null, 'not made yet');
const made = new GameFields({ surface: () => null, shortRange: { run: () => ({ ...run, hours: 18 }) } });
const first = made.product('model.short.15.refl.f2');
assert.ok(first && first === made.product('model.short.15.refl.f2'), 'kept as built');
// The long range model: its index lists its frames and fields (no radar); a frame's field is made from its columns
// (a column that cannot make a sounding reads 0), and a frame not made yet is not given.
const columns = { hour: 24, width: 2, height: 2, values: new Float32Array(4 * COLUMN_COUNT).fill(NaN) };
const longRun = { initHourUtc: 6, hours: 168, partial: true, readyHours: 24, soundings: [{ ...columns, hour: 0 }, columns] };
const longIndex = gameLongIndex(longRun);
assert.equal(longIndex.model, 'long'); assert.deepEqual(longIndex.frameHours, [0, 24]); assert.ok(!longIndex.products.some(p => p.key === 'refl'));
assert.equal(gameLongIndex(null).status, 'none');
const longFields = new GameFields({ surface: () => null, longRange: { run: () => longRun } });
const longField = JSON.parse(longFields.product('model.long.6.stp.f24').text);
assert.equal(longField.validHourUtc, 30); assert.equal(longField.width, 2); assert.equal(longField.model, 'long');
assert.equal(longFields.product('model.long.6.stp.f27'), null, 'not made yet');
// Every field of a run is offered after the storm products, the questions' first; the long range model offers every
// field its soundings give.
assert.deepEqual(modelIndex.products.slice(0, 3).map(p => p.key), ['refl', 'uh1', 'torTracks']);
assert.ok(longIndex.products.length >= 15 && longIndex.products.some(p => p.key === 'srh03') && longIndex.products.some(p => p.key === 'wind500'));
// Tracks: the last hour's rotating storms and the tornadoes so far, as coloured segments in map miles.
const trackRun = { initHourUtc: 15, tracks: [
  { id: 'S1', minute: 50, x: 16.09, y: 16.09, uh: 40 }, { id: 'S1', minute: 55, x: 17.7, y: 16.09, uh: 160, tornado: { x: 17.7, y: 16.09, mph: 120, ef: 'EF2' } },
  { id: 'S1', minute: 60, x: 19.3, y: 16.09, uh: 220, tornado: { x: 19.3, y: 16.09, mph: 140, ef: 'EF3' } }] };
const uh = gameModelTracks(trackRun, 1, 'uh1', { id: 'model.short.15.uh1.f1' }), tor = gameModelTracks(trackRun, 1, 'torTracks', { id: 'x' });
assert.equal(uh.kind, 'tracks'); assert.equal(uh.segments.length, 2); assert.ok(Math.abs(uh.segments[0].p[0] - 10) < 0.05, 'in map miles');
assert.equal(tor.segments.length, 1); assert.equal(tor.segments[0].c, 3, 'coloured by the higher rating');
assert.equal(gameModelTracks(trackRun, 0, 'torTracks', { id: 'x' }).segments.length, 0, 'none before they happen');
// The runs the server holds are offered newest first (failed and not-yet-started ones left out).
const listed = gameModelIndex({ initHourUtc: 14, hours: 18, readyHours: 3, partial: true, parameters: [] }, { runs: [
  { initHourUtc: 12, hours: 18, partial: false, readyHours: 18 }, { initHourUtc: 13, hours: 18, failed: 'x', readyHours: null },
  { initHourUtc: 14, hours: 18, partial: true, readyHours: 3 }] });
assert.deepEqual(listed.runs.map(r => [r.initHourUtc, r.status, r.readyHours]), [[14, 'running', 3], [12, 'ready', 18]]);
assert.ok(JSON.stringify(listed).includes('"initHourUtc":12,'), 'the game server finds an older run in the index');
// The outlook ensemble: an index listing the issues (newest first), paintball/spaghetti as marks, chances as a grid.
const issue = { issuedHourUtc: 12, hours: 24, runs: [
  { member: 0, cheap: null, track: [[13, 1, 100, 100, 50, 120, 0], [13.5, 1, 110, 100, 52, 130, 90], [14, 1, 120, 100, 55, 140, 150]], vtp: [{ fromHourUtc: 12, toHourUtc: 36, max: new Uint8Array(4).fill(30) }] },
  { member: 1, cheap: 1, track: [[13, 2, 300, 300, 45, 20, 0]] }] };
const eIndex = gameEnsembleIndex({ issues: [{ issuedHourUtc: 6, hours: 24, runs: 2 }, { issuedHourUtc: 12, hours: 24, runs: 2 }] }, issue);
assert.equal(eIndex.model, 'ensemble'); assert.deepEqual(eIndex.runs.map(r => r.initHourUtc), [12, 6]); assert.ok(eIndex.products.some(p => p.key === 'vtpProb2'));
assert.ok(isFieldId('model.ensemble.12.torProb.f2'));
const paint = gameEnsembleProduct(issue, 1, 'paint', { mapMiles: 500, id: 'x' }); assert.equal(paint.kind, 'tracks'); assert.equal(paint.dots.length, 2);
const spag = gameEnsembleProduct(issue, 2, 'spaghetti', { mapMiles: 500, id: 'x' }); assert.equal(spag.segments.length, 2);
const torSp = gameEnsembleProduct(issue, 2, 'torSpaghetti', { mapMiles: 500, id: 'x' }); assert.ok(torSp.segments.some(s => s.c === 4), 'an EF3 piece');
const prob = gameEnsembleProduct(issue, 2, 'torProb', { mapMiles: 500, id: 'x' }); assert.equal(prob.kind, 'field-grid'); assert.equal(prob.width, 100);
const bytesOf = b64 => zlib.zstdDecompressSync(Buffer.from(b64, 'base64'));
const pb = bytesOf(prob.data); const cell = Math.floor(115 / (500 * 1.609344 / 100)) + Math.floor(100 / (500 * 1.609344 / 100)) * 100;
assert.ok(pb[cell] > 0 && pb[cell] < 255, 'half the runs have a tornado there');
const vtp = gameEnsembleProduct(issue, 2, 'vtpProb2', { mapMiles: 500, domain: { columns: 2, cellKm: 10 }, id: 'x' }); assert.ok(bytesOf(vtp.data).some(b => b > 0));
console.log('Game field checks passed');
