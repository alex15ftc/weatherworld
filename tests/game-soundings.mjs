// The game's soundings (server/GameSoundings.js, served by server/GameProducts.js): the balloon index with town
// names, a balloon's sounding, a short range model point, cleaned as the website cleans them.
import assert from 'node:assert/strict';
import { GameSoundings, gameSounding, isSoundingId } from '../server/GameSoundings.js';
import { GameProducts } from '../server/GameProducts.js';

const profile = Array.from({ length: 30 }, (_, i) => ({ p: 960 - i * 30, heightM: 300 + i * 450, t: i < 25 ? 28 - i * 3.3 : 28 - 24 * 3.3 + (i - 24) * 2, td: 21 - i * 3.6, dir: 160 + i * 3, spd: 15 + i * 2 }));
profile.push({ p: 510.02, heightM: 5900, t: -9, td: -20, dir: 240, spd: 50 }); // (a repeated level: cleaned away)
const raw = {
  profile, parcel: profile.map(l => ({ p: l.p, t: l.t + 1 })), muParcel: [],
  params: { parcels: { mixedLayer: { cape: 2500, cin: -40, lclAglM: 800, lfcAglM: 1500, elAglM: 12000 } }, sbcape: 2800, mucape: 3000, srh01: 210, srh03: 320, shear06: 55, stp: 4.2, scp: 12, vtp: 2.1, lapseRate700500: 7.8, precipWater: 1.42, freezingM: 4300, stormMotion: { right: { u: 20, v: 5 }, left: { u: 8, v: 25 } }, meanWind: { u: 14, v: 15 } },
  display: { hazardType: 'TOR' }, context: { surface: { temperatureF: 82, dewpointF: 70 } }
};

const g = gameSounding(raw, { id: 'x', title: 'T', source: 'test' });
assert.equal(g.kind, 'sounding');
assert.equal(g.levels.length, 30, 'the repeated level is dropped');
assert.deepEqual(g.levels[0].slice(0, 4), [960, 0, 28, 21], 'heights above the ground');
assert.ok(g.levels.every((l, i) => i === 0 || l[0] < g.levels[i - 1][0]), 'pressure falls');
assert.ok(g.levels.some(l => l[3] === null), 'no dewpoint above the tropopause');
assert.equal(g.key.mlcape, 2500);
assert.equal(g.key.freezingM, 4000);
assert.deepEqual(g.motion.right, [20, 5]);
assert.deepEqual(gameSounding({ ...raw, engineMotion: { right: { u: 1, v: 2 }, left: { u: 3, v: 4 }, ordinary: { u: 5, v: 6 } } }, { id: 'y' }).motion, { right: [1, 2], left: [3, 4], mean: [5, 6] }, 'the engine\'s storm motions first, as the website');
assert.equal(g.hazard, 'TOR');

assert.ok(isSoundingId('sounding.upper.ABC'));
assert.ok(isSoundingId('sounding.upper.ABC.r36'));
assert.ok(isSoundingId('sounding.short.24.f6.120.300'));
assert.ok(!isSoundingId('sounding.upper'));

const upperAir = {
  releases: [{ hourUtc: 30 }, { hourUtc: 36 }],
  summary: () => ({ sites: [{ id: 'S1', xKm: 161, yKm: 322 }], releases: [{ hourUtc: 36 }, { hourUtc: 30 }], nextReleaseHourUtc: 42 }),
  sounding: (site, hour) => (site === 'S1' ? { ...raw, hourUtc: hour } : null)
};
let asked = null;
const shortRange = { run: init => (init === '24' ? { hours: 18 } : null), sounding: (init, hour, row, column) => { asked = { init, hour, row, column }; return { ...raw, initHourUtc: 24, forecastHour: hour, validHourUtc: 24 + hour }; } };
const towns = [{ name: 'Hamlet', x: 101, y: 200, population: 50 }, { name: 'Elm City', x: 104, y: 203, population: 40000 }];
const soundings = new GameSoundings({ upperAir, shortRange, grid: () => ({ cellKm: 4, rows: 200, columns: 201.168 }), towns: () => towns });
// (201.168 columns x 4 km over 500 map miles: 1.609344 km a map mile)
const index = soundings.index();
assert.equal(index.sites[0].name, 'Elm City', 'a bigger town a little further off names the site');
assert.equal(index.sites[0].x, 100);
assert.deepEqual(index.releases, [36, 30]);

const balloon = soundings.product('sounding.upper.S1');
assert.equal(balloon.validHourUtc, 36, 'the newest release');
assert.equal(balloon.title, 'Elm City weather balloon');
assert.equal(soundings.product('sounding.upper.S1.r30').validHourUtc, 30);
assert.equal(soundings.product('sounding.upper.NOPE'), null);

const point = soundings.product('sounding.short.24.f6.100.200');
assert.equal(point.forecastHour, 6);
assert.deepEqual(asked, { init: '24', hour: 6, row: Math.floor(200 * 1.609344 / 4), column: Math.floor(100 * 1.609344 / 4) });
assert.equal(soundings.product('sounding.short.24.f30.100.200'), null, 'past the run');
assert.equal(soundings.product('sounding.short.99.f6.100.200'), null, 'no such run');

// through the game products
const products = new GameProducts({ runtime: { lightning: null, engine: null, radarCatalog: () => ({ sites: [] }) }, soundings });
assert.equal(JSON.parse(products.product('sounding.upper').text).sites[0].id, 'S1');
const entry = products.product('sounding.upper.S1');
assert.equal(JSON.parse(entry.text).kind, 'sounding');
assert.equal(products.product('sounding.upper.S1'), entry, 'kept');

console.log('game-soundings: ok');
