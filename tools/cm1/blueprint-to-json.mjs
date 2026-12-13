// Converts the CM1 ensemble storm blueprint (radarwork's ReplicatedStorage.Radar.StormBlueprint, Version 2: eight CM1
// 500 m supercell runs, minutes 40-130, distilled into a mean and six patterns on a storm-centred 32 x 32 grid of
// 1.5 km cells) into the radar's data file. It sits in js/radar because the engine's image leaves data/ out
// (.dockerignore, .railwayignore). The Luau module is kept beside this script as it came from the Studio place.
//
//   node tools/cm1/blueprint-to-json.mjs [tools/cm1/StormBlueprint.v2.luau] [js/radar/supercell-blueprint.json]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = process.argv[2] ?? path.join(here, 'StormBlueprint.v2.luau');
const out = process.argv[3] ?? path.join(here, '..', '..', 'js', 'radar', 'supercell-blueprint.json');

// A reader for the plain table literal the generator writes: tables, keys (name = / ["name"] =), strings,
// numbers, true/false/nil and -- comments. Nothing else is needed.
function parseLuaTable(text) {
  let i = text.indexOf('return');
  if (i < 0) throw new Error('no return');
  i += 6;
  const skip = () => {
    for (;;) {
      while (i < text.length && /\s/.test(text[i])) i++;
      if (text.startsWith('--', i)) { const e = text.indexOf('\n', i); i = e < 0 ? text.length : e + 1; continue; }
      return;
    }
  };
  const value = () => {
    skip();
    const c = text[i];
    if (c === '{') return table();
    if (c === '"' || c === "'") return string();
    const m = /^(-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?|true|false|nil)/.exec(text.slice(i, i + 64));
    if (!m) throw new Error(`unexpected at ${i}: ${text.slice(i, i + 40)}`);
    i += m[0].length;
    return m[0] === 'true' ? true : m[0] === 'false' ? false : m[0] === 'nil' ? null : Number(m[0]);
  };
  const string = () => {
    const q = text[i++];
    let s = '';
    while (text[i] !== q) {
      if (text[i] === '\\') { const n = text[i + 1]; s += n === 'n' ? '\n' : n === 't' ? '\t' : n; i += 2; } else s += text[i++];
    }
    i++;
    return s;
  };
  const table = () => {
    i++;
    const list = [], map = {};
    let keyed = false;
    for (;;) {
      skip();
      if (text[i] === '}') { i++; break; }
      let key = null;
      const named = /^([A-Za-z_][A-Za-z0-9_]*)\s*=(?!=)/.exec(text.slice(i, i + 80));
      if (named) { key = named[1]; i += named[0].length; } else if (text[i] === '[') {
        i++; key = value(); skip(); if (text[i] !== ']') throw new Error('bad key'); i++; skip(); if (text[i] !== '=') throw new Error('bad key ='); i++;
      }
      const v = value();
      if (key === null) list.push(v); else { map[key] = v; keyed = true; }
      skip();
      if (text[i] === ',' || text[i] === ';') i++;
    }
    if (keyed && list.length) throw new Error('mixed table');
    return keyed ? map : list;
  };
  return value();
}

const D = parseLuaTable(fs.readFileSync(src, 'utf8'));
if (D.Version !== 2 || !Array.isArray(D.Members)) throw new Error('expected the Version 2 ensemble blueprint');
const N = D.N, NF = D.Fields.length, bytes = Buffer.from(D.Data, 'base64').length;
if (bytes !== N * N * NF * (1 + D.NModes)) throw new Error(`data is ${bytes} bytes, expected ${N * N * NF * (1 + D.NModes)}`);
for (const m of D.Members) if (m.Amp.length !== D.NModes || m.Amp.some(a => a.length !== D.Minutes.length)) throw new Error(`member ${m.Name}: amplitudes do not match`);
const keep = { source: 'CM1 ensemble storm blueprint, radarwork ReplicatedStorage.Radar.StormBlueprint (Version 2); tools/cm1/blueprint-to-json.mjs', ...D };
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(keep));
console.log(`${out}: ${D.Members.length} members, ${NF} fields, ${D.NModes} patterns, minutes ${D.Minutes[0]}-${D.Minutes.at(-1)}, ${fs.statSync(out).size} bytes`);
