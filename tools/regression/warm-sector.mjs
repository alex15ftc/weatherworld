// Warm-sector hodograph and cap measures (docs/THREE-LAYER-DESIGN.md, goal 1): steps a world like the server and, at
// 18Z, 21Z and 00Z each day, records statistics over the warm sector (surface dewpoint 60 F+, MLCAPE 500+): MLCIN,
// 700 mb temperature, the lid, 0-1 and 0-3 km helicity, the turning 850-500 mb, storms.
//   node tools/regression/warm-sector.mjs <repoDir> <seed> <days> <out.jsonl>
//   node tools/regression/warm-sector.mjs --summary <a.jsonl> [b.jsonl ...]   (medians over afternoon cases with CAPE p90 1500+)
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
if (process.argv[2] === '--summary') {
  for (const file of process.argv.slice(3)) {
    const rows = fs.readFileSync(file, 'utf8').trim().split('\n').flatMap(l => JSON.parse(l).rows).filter(r => ['21Z', '0Z'].includes(r.label) && r.warmCells > 300 && r.capeP90 > 1500);
    const med = k => { const v = rows.map(r => r[k]).filter(x => x !== null).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : null; };
    console.log(`${file}: cases ${rows.length} srh01 ${med('srh1Med')} srh03 ${med('srh3Med')} ratio ${med('ratio31')} turn850-500 ${med('turn850_500')} dir850 ${med('dir850')} dir500 ${med('dir500')} cin ${med('cinMed')} storms ${med('storms')}`);
  }
  process.exit(0);
}
const [repo, seedArg, daysArg, outPath] = process.argv.slice(2);
const R = pathToFileURL(repo.endsWith('/') ? repo : repo + '/').href;
const { avoidBackgroundThrottling } = await import(R + 'js/runtime/processPriority.node.js');
avoidBackgroundThrottling();
const { AtmosphereWorld } = await import(R + 'js/world/AtmosphereWorld.js');
const seed = Number(seedArg), days = Number(daysArg ?? 10);
const atmosphere = new AtmosphereWorld({ seed, steering: JSON.parse(process.env.REG_STEERING || '{}'), qg: JSON.parse(process.env.REG_QG || "{}"), regional: JSON.parse(process.env.REG_REGIONAL || '{}'), stormPropensity: process.env.REG_PROPENSITY ? Number(process.env.REG_PROPENSITY) : null }), world = atmosphere.world;   // (REG_QG: large-scale settings as JSON, as the regression suite)
const out = fs.createWriteStream(outPath);
const q = (a, f) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return Math.round(s[Math.min(s.length - 1, Math.floor(f * s.length))] * 10) / 10; };
const vec = (spd, dir) => { const r = dir * Math.PI / 180; return [-spd * Math.sin(r), -spd * Math.cos(r)]; };
const dirOf = (u, v) => Math.round((Math.atan2(-u, -v) * 180 / Math.PI + 360) % 360);
function sample(label) {
  const W = [], all = { ascent: [], w500: [] };
  world.forEachCell(cell => {
    const s = cell.derived?.sounding, f = cell.features ?? {};
    all.ascent.push(Number(f.ascentCoolingKh) || 0); all.w500.push(cell.levels?.[500]?.windSpeed ?? 0);
    if (!s || !(cell.surface?.dewpoint >= 60) || !(s.mlcape >= 500)) return;
    W.push({ cin: Math.abs(s.mlcin ?? 0), cape: s.mlcape, srh1: s.srh01, srh3: s.srh03, t700: cell.levels[700].temperature, capLift: Number(f.capLiftK) || 0, lid: Number(f.emlInfluence) || 0, ascent: Number(f.ascentCoolingKh) || 0,
      w850: vec(cell.levels[850].windSpeed, cell.levels[850].windDirection), w700: vec(cell.levels[700].windSpeed, cell.levels[700].windDirection), w500: vec(cell.levels[500].windSpeed, cell.levels[500].windDirection) });
  });
  const mean = k => { const s = W.reduce((a, x) => [a[0] + x[k][0], a[1] + x[k][1]], [0, 0]); return [s[0] / (W.length || 1), s[1] / (W.length || 1)]; };
  const turn = (a, b) => { let d = dirOf(...b) - dirOf(...a); while (d > 180) d -= 360; while (d < -180) d += 360; return d; };
  const m850 = mean('w850'), m700 = mean('w700'), m500 = mean('w500');
  const storms = (world.storms ?? []).filter(st => st.active), b = {};
  for (const l of atmosphere.boundaries ?? []) b[l.type] = (b[l.type] ?? 0) + 1;
  return { label, warmCells: W.length,
    cinMed: q(W.map(x => x.cin), 0.5), capped25: W.length ? Math.round(100 * W.filter(x => x.cin > 25).length / W.length) : null, capeP90: q(W.map(x => x.cape), 0.9),
    t700Med: q(W.map(x => x.t700), 0.5), capLiftMed: q(W.map(x => x.capLift), 0.5), capLiftP90: q(W.map(x => x.capLift), 0.9), lidMed: q(W.map(x => x.lid), 0.5), ascentWarmMed: q(W.map(x => x.ascent), 0.5),
    ascentMapP90: q(all.ascent, 0.9), w500MapP90: q(all.w500, 0.9),
    srh1Med: q(W.map(x => x.srh1), 0.5), srh3Med: q(W.map(x => x.srh3), 0.5), srh1P90: q(W.map(x => x.srh1), 0.9), srh3P90: q(W.map(x => x.srh3), 0.9),
    ratio31: (() => { const r = W.filter(x => x.srh1 > 50).map(x => x.srh3 / x.srh1); return q(r, 0.5); })(),
    dir850: dirOf(...m850), dir700: dirOf(...m700), dir500: dirOf(...m500), turn850_500: turn(m850, m500), turn850_700: turn(m850, m700),
    storms: storms.length, supercells: storms.filter(st => /supercell/.test(st.mode ?? '')).length, tornadoesTotal: world.stormEngine?.totalTornadoes ?? 0, boundaries: b };
}
const hourNow = () => world.stormEngine?.validHourUtc ?? world.validHourUtc;
const start = Date.now();
for (let day = 0; day < days; day++) {
  const rows = [];
  for (let step = 0; step < 48; step++) {
    atmosphere.advanceLikeServer(0.5);
    const h = Math.round(hourNow() % 24 * 2) / 2;
    if ([18, 21, 0].includes(h)) rows.push(sample(`${h}Z`));
  }
  out.write(JSON.stringify({ seed, day, rows }) + '\n');
  process.stderr.write(`seed ${seed} day ${day} done ${((Date.now() - start) / 60000).toFixed(1)} min\n`);
}
out.end();
