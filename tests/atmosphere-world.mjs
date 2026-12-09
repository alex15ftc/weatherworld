import assert from 'node:assert/strict';
import v8 from 'node:v8';
import { AtmosphereWorld } from '../js/world/AtmosphereWorld.js';

// Storms on the redesigned atmosphere: three days from a short spin-up. The checks are on
// what must hold whatever the weather: the storm engine gets every field it reads, storms
// form only in unstable air, and what they do to the air lasts and then fades. (When they
// form is not checked on three days: a passing system can set storms off at any hour.
// scripts/storm-prototype.mjs reports the hours over a longer run.)
const atmosphere = new AtmosphereWorld({ seed: 2, spinUpDays: 10 });
const world = atmosphere.world;

// --- Every cell carries what the storm engine reads.
world.forEachCell(cell => {
  for (const value of [cell.derived.cape, cell.derived.cin, cell.derived.srh, cell.derived.bulkShear, cell.derived.sounding.mlcape, cell.features.convergenceLift, cell.features.synopticAscent, cell.features.surfaceHeating, cell.features.warmSector, cell.dynamics.terrainLiftMs, cell.dynamics.forcingScore, cell.dynamics.convectiveReadiness, cell.mesoscaleFields.effectiveInflow])
    assert.ok(Number.isFinite(value), 'a field the storm engine reads is missing');
  assert.ok(cell.features.convergenceLift >= 0 && cell.features.convergenceLift <= 1 && cell.features.synopticAscent >= 0 && cell.features.synopticAscent <= 1);
});
assert.ok(world.cells[25][3].terrain.slopeX < 0, 'the ground rises to the west');
assert.ok(Array.isArray(world.mesoscale.boundaries), 'the analysed lines are kept for the maps');
// Nothing is drawn around a line for storms to find, and there are no outflow rings: a front,
// a dryline or a cold pool reaches a storm only through the winds and the air.
assert.equal(world.synopticObjects, undefined);
world.forEachCell(cell => { assert.equal(cell.features.explicitBoundaryInfluence ?? 0, 0); });

// --- Three days of weather.
const born = [], seen = new Set();
let coolest = 0, peakActive = 0;
for (let step = 0; step < 3 * 48; step++) {
  atmosphere.advance(0.5);
  assert.equal(world.validHourUtc, world.stormEngine.validHourUtc, 'atmosphere and storms keep the same time');
  peakActive = Math.max(peakActive, world.storms.filter(s => s.active).length);
  for (const storm of world.storms) {
    if (seen.has(storm.id)) continue;
    seen.add(storm.id);
    if (storm.parentId) continue;   // the left-moving member of a split: it came from its parent, not from the air
    // (INFLOW, 2026-11-22: a storm that came in from the margin round the map was born up to 11 cells off the grid, in
    // the air of the nearest cell inside it - InitiationEngine - so its air is read there too)
    const clamp = (v, n) => Math.min(n - 1, Math.max(0, v));
    const cell = world.cells[clamp(storm.sourceCell.y, world.height)][clamp(storm.sourceCell.x, world.width)];
    const formedOnMap = storm.sourceCell.x >= 0 && storm.sourceCell.y >= 0 && storm.sourceCell.x < world.width && storm.sourceCell.y < world.height;
    born.push({ utc: ((storm.createdHourUtc % 24) + 24) % 24, cape: storm.sourceCell.cape, formedOnMap, entered: Number.isFinite(storm.enteredHourUtc), dewpoint: cell.surface.dewpoint });
  }
  for (const value of atmosphere.regional.coldPool) coolest = Math.max(coolest, value);
}
assert.ok(born.length >= 5, `storms form (${born.length} in three days)`);
assert.ok(born.every(s => s.cape >= 300), 'only where there is instability to feed them');
// Formed over the map, or formed in the margin and came onto it (INFLOW). Not where it is when first seen: that is up to
// half an hour of motion later, and a margin storm that clips a corner of the map can already be past the next edge
// (2026-12-08, seed 2: one crossed the south-east corner and was 6 km past the east edge by the end of its step).
assert.ok(born.every(s => s.formedOnMap || s.entered), 'formed on the map or came onto it');
assert.ok(coolest > 1.5, `storms leave rain-cooled air behind them (${coolest.toFixed(1)} K at most)`);

// --- The cooled air recovers once the storms are gone.
// --- A saved world carries on exactly as the original does (storms, cold pools and all).
{
  const print = a => { let t = 0, cape = 0; a.world.forEachCell(cell => { t += cell.surface.temperature; cape += cell.derived.cape; }); return [a.world.validHourUtc, t.toFixed(6), cape.toFixed(3), a.world.storms.map(s => `${s.id}:${s.positionKm.x.toFixed(3)}:${s.intensity.toFixed(5)}`).join(','), Math.max(...a.regional.coldPool).toFixed(5), a.model.psi1[777].toFixed(3)].join('|'); };
  const resumed = AtmosphereWorld.restore(v8.deserialize(v8.serialize(atmosphere.saveState())));
  assert.equal(print(resumed), print(atmosphere), 'the restored world is the saved one');
  atmosphere.advance(6); resumed.advance(6);
  assert.equal(print(resumed), print(atmosphere), 'and six hours later they still agree');
  assert.equal(AtmosphereWorld.restore({ version: 0 }), null, 'a state in another layout is refused');
}

// --- A cold pool is the atmosphere's own: it shows in the temperature and pressure, its edge
// is found as an outflow boundary, and it warms back up once the storm is gone.
world.storms = [];
atmosphere.stormsEnabled = false;
// Earlier storms' pools are cleared and the air given a step to show it, so that what follows
// is this pool alone.
atmosphere.regional.coldPool.fill(0);
atmosphere.advance(0.5);
// The pool goes where the air is one air mass: the strip from it to the cell it is compared with
// (12 cells east), and 100 km round that, with the least spread of surface temperature and dewpoint.
// Dropped on a front, the warm air the wind brings over it and a comparison cell across the front
// would be what is measured, not the pool; beside a dryline, the dryline is the line analysed there
// (2026-11-17: the steering's look-ahead, c9c5474, moved a front
// under the fixed spot this test used, 520 km x 400 km).
const spot = (() => {
  const r = Math.ceil(100 / world.cellSizeKm);
  let best = null;
  for (let y = r; y < world.height - r; y++) for (let x = r; x < world.width - 12 - r; x++) {
    let lo = Infinity, hi = -Infinity, dlo = Infinity, dhi = -Infinity;
    for (let yy = y - r; yy <= y + r; yy++) for (let xx = x - r; xx <= x + 12 + r; xx++) {
      const { temperature: t, dewpoint: d } = world.cells[yy][xx].surface;
      lo = Math.min(lo, t); hi = Math.max(hi, t); dlo = Math.min(dlo, d); dhi = Math.max(dhi, d);
    }
    const spread = hi - lo + dhi - dlo;
    if (!best || spread < best.spread) best = { xKm: (x + 0.5) * world.cellSizeKm, yKm: (y + 0.5) * world.cellSizeKm, spread };
  }
  return best;
})();
// What the pool does is measured against a twin of this world without it, stepped alongside (since 2026-11-18:
// until then against a cell 12 cells east, which the weather passing over moves too. With the jet's upper wind 13.5
// to 15.5 and core shear 10 to 14 m/s a pressure surge was crossing: both cells rose 2.4-2.8 hPa in the half hour,
// and the pool's share, the difference, read 0.46.)
const twin = AtmosphereWorld.restore(structuredClone(atmosphere.saveState({ forecast: true })));
twin.world.storms = []; twin.stormsEnabled = false;
atmosphere.regional.addColdPool(spot.xKm, spot.yKm, 45, 6);
// The wind carries the pool along, so it is looked for where it has got to: the cell that is
// coldest against its air mass half an hour later, compared with the same cell of the twin.
const cell = k => world.cells[Math.floor(k / world.width)][k % world.width], twinCell = k => twin.world.cells[Math.floor(k / world.width)][k % world.width];
atmosphere.advance(0.5); twin.advance(0.5);
// (Within 130 km of where it was put: storms that form meanwhile make pools of their own.)
const pool = atmosphere.regional.coldPool, near = k => Math.hypot((k % world.width + 0.5) * world.cellSizeKm - spot.xKm, (Math.floor(k / world.width) + 0.5) * world.cellSizeKm - spot.yKm) <= 130;
const at = pool.reduce((best, value, k) => (near(k) && value > pool[best] ? k : best), Math.floor(spot.yKm / world.cellSizeKm) * world.width + Math.floor(spot.xKm / world.cellSizeKm));
console.log(`cold pool put at ${spot.xKm.toFixed(0)}, ${spot.yKm.toFixed(0)} km (temperature and dewpoint spread ${spot.spread.toFixed(1)} F round it)`);
assert.ok(pool[at] > 3, `the pool is still there half an hour on (${pool[at].toFixed(1)} K)`);
const colder = cell(at).surface.temperature - twinCell(at).surface.temperature;
assert.ok(colder < -5, `the air in the pool is colder (${colder.toFixed(1)} F against the same air without it)`);
const higher = cell(at).surface.seaLevelPressure - twinCell(at).surface.seaLevelPressure;
assert.ok(higher > 0.5, `and the pressure under it higher (${higher.toFixed(2)} hPa)`);
assert.ok(atmosphere.boundaries.some(line => line.type === 'outflow'), `its edge is an outflow boundary (found: ${atmosphere.boundaries.map(b => b.type).join(', ')})`);
// It warms back up within a day: the same pool put into the twin, with no storms and no other pools, over 24 hours (a
// night, when only the wind's mixing wears it down, and a day of sun).
// (2026-12-09: until then the strongest pool anywhere on the map, 18 hours on. With the steering aimed at the best tornado
// setups and the large-scale jet 1.5 m/s weaker that was the night's storms' pools at 13Z, 79 cells over 1.4 K centred
// 200 km away, before the sun had worked on them; and this pool alone, put in at 19Z, kept 2.2 of its 5.6 K through the
// lighter night winds, as real outflow pools often last into the morning.)
twin.regional.coldPool.fill(0); twin.regional.addColdPool(spot.xKm, spot.yKm, 45, 6);
const strongest = () => Math.max(...twin.regional.coldPool);
twin.advance(0.5);
const early = strongest();
twin.advance(24);
assert.ok(strongest() < 0.25 * early, `it warms back up (${early.toFixed(1)} K, then ${strongest().toFixed(1)} K a day later)`);

// --- Deterministic.
const run = () => { const a = new AtmosphereWorld({ seed: 5, spinUpDays: 4 }); a.advance(18); return a.world.storms.map(s => `${s.id}:${s.positionKm.x.toFixed(2)}:${s.intensity.toFixed(4)}`).join('|') + a.world.cells[20][30].derived.cape.toFixed(3); };
assert.equal(run(), run());
console.log(`atmosphere world passed (${born.length} storms in three days, up to ${peakActive} at once, ${world.stormEngine.totalTornadoes} tornadoes)`);
