// Synoptic setups and what came of them (docs/THREE-LAYER-DESIGN.md): steps a world like the server and, for each
// convective day (12Z-12Z), records (winds in kt, as the cells hold them) the large-scale ingredients over the map between 15Z and 03Z and the day's tornadoes.
// The question it answers is meteorological, not one of frequency: do outbreaks come with the setups that bring them
// in reality (a strong mid-level jet streak over the warm sector, height falls, a low-level jet, a deepening low), and do
// days without them stay quiet?
//   node tools/regression/synoptic-outcomes.mjs <repoDir> <seed> <days> <out.jsonl>       (REG_QG: large-scale settings)
//   node tools/regression/synoptic-outcomes.mjs --summary <name>=<a.jsonl,b.jsonl,...> ...
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const efOf = mph => (mph >= 201 ? 5 : mph >= 166 ? 4 : mph >= 136 ? 3 : mph >= 111 ? 2 : mph >= 86 ? 1 : mph >= 65 ? 0 : -1);
const q = (a, f) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(f * s.length))]; };

if (process.argv[2] === '--summary') { summary(process.argv.slice(3)); process.exit(0); }

const [repo, seedArg, daysArg, outPath] = process.argv.slice(2);
const R = pathToFileURL(repo.endsWith('/') ? repo : repo + '/').href;
const { AtmosphereWorld } = await import(R + 'js/world/AtmosphereWorld.js');
const seed = Number(seedArg), days = Number(daysArg ?? 8);
const atmosphere = new AtmosphereWorld({ seed, steering: JSON.parse(process.env.REG_STEERING || '{}'), qg: JSON.parse(process.env.REG_QG || '{}'), regional: JSON.parse(process.env.REG_REGIONAL || '{}'), stormPropensity: process.env.REG_PROPENSITY ? Number(process.env.REG_PROPENSITY) : null }), world = atmosphere.world;
const out = fs.createWriteStream(outPath);
const hourOf = () => ((world.validHourUtc % 24) + 24) % 24;
// step to 12Z
while (Math.abs(hourOf() - 12) > 0.01) atmosphere.advanceLikeServer(0.5);

function ingredients() {
  const warm = { w500: [], w850: [], cape: [], srh1: [], srh3: [], shear: [], stp: [], fall: [] };
  let jet250 = 0, jet500 = 0, slp = Infinity, fall = 0, ascent = 0;
  world.forEachCell(cell => {
    jet250 = Math.max(jet250, cell.levels[250]?.windSpeed ?? 0); jet500 = Math.max(jet500, cell.levels[500].windSpeed);
    slp = Math.min(slp, cell.surface.seaLevelPressure ?? cell.surface.pressure); fall = Math.min(fall, cell.levels[500].heightTendencyDm12h ?? 0);
    ascent = Math.max(ascent, cell.features?.ascentCoolingKh ?? 0);
    const s = cell.derived?.sounding;
    if (!s || !(cell.surface.dewpoint >= 60) || !(s.mlcape >= 500)) return;
    warm.w500.push(cell.levels[500].windSpeed); warm.w850.push(cell.levels[850].windSpeed); warm.cape.push(s.mlcape); warm.srh1.push(s.srh01); warm.srh3.push(s.srh03);
    warm.shear.push(s.shear06); warm.stp.push(cell.derived.stp ?? 0); warm.fall.push(cell.levels[500].heightTendencyDm12h ?? 0);
  });
  return { warmCells: warm.cape.length, jet250, jet500, slp, fall, ascent,
    warmJet500: q(warm.w500, 0.9), warmLlj: q(warm.w850, 0.9), warmFall: q(warm.fall, 0.1), cape: q(warm.cape, 0.9), srh1: q(warm.srh1, 0.9), srh3: q(warm.srh3, 0.9), shear: q(warm.shear, 0.9), stp: q(warm.stp, 0.9) };
}

for (let day = 0; day < days; day++) {
  const tornadoes = new Map(), samples = [];
  for (let step = 0; step < 48; step++) {
    atmosphere.advanceLikeServer(0.5);
    for (const s of world.storms) if (s.tornado?.onGround) {
      const key = `${s.id}#${s.tornado.cycleCount}`, mph = s.tornado.ratedWindMph ?? s.tornado.peakWindSpeedMph ?? s.tornado.windSpeedMph ?? 0;
      tornadoes.set(key, Math.max(tornadoes.get(key) ?? -1, efOf(mph)));
    }
    const h = hourOf();
    if ([15, 18, 21, 0, 3].some(x => Math.abs(h - x) < 0.01)) samples.push(ingredients());
  }
  const most = key => Math.max(...samples.map(s => s[key] ?? -Infinity)), least = key => Math.min(...samples.map(s => s[key] ?? Infinity));
  const efs = [...tornadoes.values()];
  const row = { seed, day, tornadoes: efs.length, strong: efs.filter(e => e >= 2).length, violent: efs.filter(e => e >= 4).length,
    jet250Kt: Math.round(most("jet250")), jet500Kt: Math.round(most("jet500")), warmJet500Kt: Math.round(most("warmJet500") || 0), warmLljKt: Math.round(most("warmLlj") || 0),
    fallDm12h: Math.round(least('fall') * 10) / 10, warmFallDm12h: Math.round((least('warmFall') || 0) * 10) / 10, slpMin: Math.round(least('slp') * 10) / 10, ascentKh: Math.round(most('ascent') * 100) / 100,
    cape: Math.round(most('cape') || 0), srh1: Math.round(most('srh1') || 0), srh3: Math.round(most('srh3') || 0), shearKt: Math.round((most('shear') || 0)), stp: Math.round((most('stp') || 0) * 10) / 10, warmCells: most('warmCells') };
  out.write(JSON.stringify(row) + '\n');
  process.stderr.write(`seed ${seed} day ${day}: ${row.tornadoes} tornadoes, 500 mb jet over warm sector ${row.warmJet500Kt} kt\n`);
}
out.end();

// --- Summary: for each named run, how outbreaks relate to their setups.
function summary(args) {
  const rank = a => { const order = a.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]), r = new Array(a.length); order.forEach(([, i], k) => { r[i] = k; }); return r; };
  const spearman = (a, b) => { const ra = rank(a), rb = rank(b), n = a.length, ma = (n - 1) / 2; let num = 0, da = 0, db = 0; for (let i = 0; i < n; i++) { num += (ra[i] - ma) * (rb[i] - ma); da += (ra[i] - ma) ** 2; db += (rb[i] - ma) ** 2; } return num / Math.sqrt(da * db); };
  const med = a => q(a, 0.5);
  for (const arg of args) {
    const [name, files] = arg.split('=');
    const days = files.split(',').flatMap(f => fs.readFileSync(f, 'utf8').trim().split('\n').map(l => JSON.parse(l)));
    const outbreak = d => d.tornadoes >= 20 || d.strong >= 4, quiet = d => d.tornadoes <= 3;
    const forced = d => d.warmJet500Kt >= 50 && d.warmFallDm12h <= -3 && d.warmLljKt >= 40;
    const ob = days.filter(outbreak), oq = days.filter(quiet);
    const line = (label, set) => `${label} (${set.length}): 500 mb jet over warm sector ${med(set.map(d => d.warmJet500Kt))} kt, 250 mb jet ${med(set.map(d => d.jet250Kt))} kt, LLJ ${med(set.map(d => d.warmLljKt))} kt, 500 mb height fall ${med(set.map(d => d.warmFallDm12h))} dam/12h, low ${med(set.map(d => d.slpMin))} hPa, SRH01 ${med(set.map(d => d.srh1))}, STP ${med(set.map(d => d.stp))}, CAPE ${med(set.map(d => d.cape))}`;
    console.log(`\n== ${name}: ${days.length} days`);
    console.log(line('outbreak days', ob)); console.log(line('quiet days   ', oq));
    for (const key of ['warmJet500Kt', 'jet250Kt', 'warmLljKt', 'warmFallDm12h', 'slpMin', 'srh1', 'stp', 'cape']) {
      const sign = ['warmFallDm12h', 'slpMin'].includes(key) ? -1 : 1;
      console.log(`  rank correlation with tornadoes: ${key.padEnd(14)} ${(sign * spearman(days.map(d => d[key]), days.map(d => d.tornadoes))).toFixed(2)}   with EF2+: ${(sign * spearman(days.map(d => d[key]), days.map(d => d.strong))).toFixed(2)}`);
    }
    const f = days.filter(forced), nf = days.filter(d => !forced(d));
    console.log(`  forced days (warm-sector 500 mb jet 50+ kt, height falls 3+ dam/12h, LLJ 40+ kt): ${f.length}, outbreak on ${f.filter(outbreak).length}; unforced: ${nf.length}, outbreak on ${nf.filter(outbreak).length}`);
    console.log(`  outbreaks without a strong mid-level jet over the warm sector (<50 kt): ${ob.filter(d => d.warmJet500Kt < 50).length} of ${ob.length}`);
  }
}
