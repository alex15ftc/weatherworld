// The sounding view's exports (js/forecast/soundingExport.js): a small column as the server sends one (ground up,
// wind in kt), written as CSV, SHARPpy text and the High Risk JSON file.
import assert from 'node:assert/strict';
import { exportLevels, exportSounding, soundingFile, toSharppy, validTime } from '../js/forecast/soundingExport.js';

// A small column (ground up), its dewpoint good up to the tropopause at 250 mb.
const sounding = {
  validHourUtc: 33.5, row: 20, column: 20, tdTopP: 250,
  context: { surface: { temperatureF: 69.6, dewpointF: 65.0, pressureMb: 987.2 } },
  params: { mlcape: 2216, mlcin: -134, srh01: 71, shear06: 19, stp: 0.04, parcels: { mixedLayer: { cape: 2216, cin: -134, lclAglM: 787 } } },
  display: { hazardType: 'NONE' },
  profile: [
    { p: 926.37, heightM: 536.0, t: 20.88, td: 18.33, dir: 82.2, spd: 13.9 },
    { p: 850, heightM: 1240, t: 17.1, td: 14.2, dir: 150, spd: 25 },
    { p: 500, heightM: 5800, t: -12, td: -30, dir: 250, spd: 45 },
    { p: 200, heightM: 12100, t: -55, td: -70, dir: 260, spd: 70 },
    { p: 100, heightM: 16354.7, t: -55.6, td: -75.6, dir: 352, spd: 55 }
  ]
};
const worldDate = hour => (hour > 0 ? { date: '11/30/26', day: 5 } : null);

const levels = exportLevels(sounding);
assert.equal(levels.length, 5);
assert.deepEqual(levels[0], { p: 926.4, heightM: 536, t: 20.9, td: 18.3, dir: 82, spd: 14 });
assert.equal(levels[3].td, null, 'no dewpoint above the tropopause');
assert.equal(levels[2].td, -30, 'the dewpoint below it stays');

const time = validTime(sounding, worldDate);
assert.equal(time.stamp, '261130/0930');
assert.equal(validTime(sounding).stamp, '000101/0930', 'without the locked clock the date is a placeholder');

// CSV: a header, one row a level, an empty cell where the dewpoint is missing.
const csv = exportSounding(sounding, 'csv', { title: '250 mi east, 250 mi south' }, worldDate);
assert.equal(csv.fileName, 'highrisk-sounding-250-mi-east-250-mi-south-261130-0930z.csv');
const lines = csv.text.trim().split('\n'), header = lines.findIndex(l => l.startsWith('pressure_mb'));
assert.ok(header > 0 && lines.slice(0, header).every(l => l.startsWith('#')));
assert.equal(lines.length - header - 1, 5);
assert.equal(lines.at(-2), '200,12100,-55,,260,70');

// SHARPpy: SPC's layout, -9999.00 where missing, 6 columns a line.
const spc = toSharppy(sounding, { title: 'Elm City' }, worldDate).split('\n');
assert.equal(spc[0], '%TITLE%'); assert.equal(spc[1], ' HRSK   261130/0930');
const raw = spc.slice(spc.indexOf('%RAW%') + 1, spc.indexOf('%END%'));
assert.equal(raw.length, 5);
for (const line of raw) assert.equal(line.split(',').length, 6);
assert.match(raw[3], /-9999\.00/);
assert.equal(Number(raw[0].split(',')[0]), 926.4);

// The High Risk file: what the Sounding Lab reads back.
const file = soundingFile(sounding, { title: 'Elm City', xMi: 250.04, yMi: 250, source: 'live world analysis' }, worldDate);
assert.equal(file.format, 'high-risk-sounding'); assert.equal(file.version, 1); assert.equal(file.simulated, true);
assert.equal(file.levels.length, 5); assert.equal(file.place.xMi, 250); assert.equal(file.key.mlcape, 2216); assert.equal(file.tropopauseMb, 250);
const json = exportSounding(sounding, 'json', { title: 'Elm City' }, worldDate);
assert.deepEqual(JSON.parse(json.text).levels, file.levels);
assert.throws(() => exportSounding(sounding, 'pdf'));

console.log('sounding export passed');
