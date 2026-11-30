// A sounding shown over a page, on one screen: the skew-T down the left, the hodograph beside it, and under the
// hodograph the numbers: a row of the key ones first (in plain words, as a chaser reads them), then the full tables
// as on a SHARPpy-style sounding. Every page opens soundings here (the mesoanalysis page's balloons and admin
// points, the model pages' points), so they all look and read the same. On a screen too small for one view the
// parts stack and scroll.
import { drawSounding, drawHodograph } from '../sounding.js';
import { EXPORT_FORMATS, exportSounding, soundingFile } from '../forecast/soundingExport.js';
import { loadCalendar, dateText } from '../pageCalendar.js';
import { cleanSounding, finite } from '../forecast/soundingClean.js';

// --- Clean data (js/forecast/soundingClean.js: the game's soundings are cleaned the same way).
export { cleanSounding };

// --- The numbers.
const HAZARD_COLOURS = { 'PDS TOR': '#ff4dff', TOR: '#ff4d4d', 'MRGL TOR': '#ff8a8a', SVR: '#facc15', 'MRGL SVR': '#38bdf8', NONE: '#94a3b8' };
const HAZARD_WORDS = { 'PDS TOR': 'Particularly dangerous tornado setup', TOR: 'Tornado setup', 'MRGL TOR': 'Marginal tornado setup', SVR: 'Severe storm setup', 'MRGL SVR': 'Marginal severe setup', NONE: 'No severe setup' };
const n = (v, digits = 0) => (finite(v) ? Number(v).toFixed(digits) : '—');
// (CIN is held at -500 J/kg by the diagnosis: a value there means "at least that much")
const cinText = v => (!finite(v) ? '—' : Number(v) <= -499.5 ? '≤ −500' : Number(v) > -0.5 ? '0' : `−${Math.abs(Number(v)).toFixed(0)}`);
const heightText = (v, cape) => (!(Number(cape) > 0) ? 'none' : finite(v) ? n(v) : '—');
// The violent tornado parameter's two low-level terms (js/sounding.js diagnoseViolentTornadoParameter): 3CAPE / 50 J/kg,
// capped at 2, and the 0-3 km lapse rate / 6.5 C/km.
const vtpTerms = (p, d) => { const cape = Number(p.cape03 ?? d.cape03), lapse = Number(p.lapseRate03km); return finite(cape) && finite(lapse) ? `${Math.min(2, Math.max(0, cape) / 50).toFixed(2)} × ${(Math.max(0, lapse) / 6.5).toFixed(2)}` : '—'; };
const from = v => (v && finite(v.u) && finite(v.v) ? `${String(Math.round((Math.atan2(-v.u, -v.v) * 180 / Math.PI + 360) % 360) % 360).padStart(3, '0')}/${Math.round(Math.hypot(v.u, v.v))} kt` : '—');

// The key numbers, each with what it means at a glance (the thresholds are SPC's usual rules of thumb).
function keyNumbers(sounding) {
  const p = sounding.params, d = sounding.display ?? {}, ml = p.parcels?.mixedLayer ?? {};
  const level = (v, steps) => steps.findLastIndex(s => Number(v) >= s);
  const words = ['low', 'some', 'high', 'extreme'];
  const tile = (name, value, unit, note, rank) => `<div class="snd-key${rank >= 2 ? ' hot' : ''}"><span>${name}${note ? `<em>${note}</em>` : ''}</span><b>${value}</b><small>${unit}</small></div>`;
  const cape = Number(ml.cape ?? p.mlcape), cin = Number(ml.cin ?? p.mlcin);
  return [
    tile('Fuel', n(cape), 'MLCAPE J/kg', words[Math.max(0, level(cape, [0, 1000, 2500, 4000]))], level(cape, [0, 1000, 2500, 4000])),
    tile('Cap', cinText(cin), 'MLCIN J/kg', !finite(cin) ? '' : cin > -25 ? 'weak' : cin > -100 ? 'moderate' : 'strong', 0),
    tile('Shear', n(p.shear06), '0-6 km kt', words[Math.max(0, level(p.shear06, [0, 30, 40, 60]))], level(p.shear06, [0, 30, 40, 60])),
    tile('Spin', n(p.srh01), '0-1 km SRH', words[Math.max(0, level(p.srh01, [0, 100, 200, 400]))], level(p.srh01, [0, 100, 200, 400])),
    tile('Tornado', n(p.stp, 1), 'STP', words[Math.max(0, level(p.stp, [0, 1, 3, 6]))], level(p.stp, [0, 1, 3, 6])),
  ].join('');
}

export function soundingTables(sounding) {
  const p = sounding.params, d = sounding.display ?? {}, motion = sounding.engineMotion ?? { right: p.stormMotion?.right, left: p.stormMotion?.left, ordinary: p.meanWind };
  const parcel = (name, row = {}) => `<tr><td>${name}</td><td>${n(row.cape)}</td><td>${cinText(row.cin)}</td><td>${n(row.lclAglM)}</td><td>${n(row.liftedIndex, 1)}</td><td>${heightText(row.lfcAglM, row.cape)}</td><td>${heightText(row.elAglM, row.cape)}</td></tr>`;
  const list = rows => `<dl>${rows.map(([name, value]) => `<dt>${name}</dt><dd>${value}</dd>`).join('')}</dl>`;
  return `
    <section class="wide"><table><tr><th>Parcel</th><th>CAPE</th><th>CIN</th><th>LCL m</th><th>LI</th><th>LFC m</th><th>EL m</th></tr>
      ${parcel('Surface', p.parcels?.surface)}${parcel('Mixed layer', p.parcels?.mixedLayer)}${parcel('Most unstable', p.parcels?.mostUnstable)}</table></section>
    <section><table><tr><th>Layer</th><th>SRH</th><th>Shear kt</th></tr>
      <tr><td>0-1 km</td><td>${n(p.srh01)}</td><td>${n(p.shear01)}</td></tr><tr><td>0-3 km</td><td>${n(p.srh03)}</td><td>${n(p.shear03)}</td></tr>
      <tr><td>0-6 km</td><td></td><td>${n(p.shear06)}</td></tr><tr><td>0-8 km</td><td></td><td>${n(d.shear08)}</td></tr></table>
      ${list([['Right mover', from(motion.right)], ['Left mover', from(motion.left)], ['Mean wind', from(motion.ordinary)], ['Storm-rel. 4-6 km', `${n(d.srw46)} kt`], ['Critical angle', `${n(p.criticalAngle)}°`]])}</section>
    <section>${list([['Precip. water', `${n(p.precipWater, 2)} in`], ['3CAPE', `${n(p.cape03 ?? d.cape03)} J/kg`], ['DCAPE', `${n(p.dcape)} J/kg`], ['Lapse 0-3 km', `${n(p.lapseRate03km, 1)} °C/km`], ['Lapse 3-6 km', `${n(d.lapse36, 1)} °C/km`], ['Lapse 700-500', `${n(p.lapseRate700500, 1)} °C/km`], ['Freezing level', `${n(d.freezingAglM)} m`], ['Wet-bulb zero', `${n(d.wetBulbZeroAglM)} m`], ['RH low / mid', `${n(d.lowRh)} / ${n(d.midRh)} %`]])}</section>
    <section>${list([['Supercell (SCP)', n(p.scp, 1)], ['Tornado (STP)', n(p.stp, 1)], ['Violent (VTP)', n(p.vtp, 1)], ['VTP = STP ×', vtpTerms(p, d)], ['Hail (SHIP)', n(d.ship, 1)], ['Wind damage', n(d.windDamage, 1)]])}</section>`;
}
function hazardLine(sounding) {
  const hazard = sounding.display?.hazardType ?? 'NONE';
  return `<span class="snd-hazard" style="--c:${HAZARD_COLOURS[hazard] ?? HAZARD_COLOURS.NONE}"><b>${hazard}</b>${HAZARD_WORDS[hazard] ?? ''}</span>`;
}

const STYLE = `
  .snd-over { position: fixed; inset: 0; z-index: 60; background: rgba(4, 8, 14, .7); display: flex; align-items: center; justify-content: center; padding: 16px; }
  .snd-box { --frost: #e8eef6; --muted: #93a2b7; --edge: #24324a; --panel: #0a0f17; background: #0b1220; color: var(--frost); border: 1px solid var(--edge); border-radius: 16px;
    padding: 14px 16px 16px; width: min(1480px, 100%); height: min(940px, 100%); display: flex; flex-direction: column; gap: 10px; font-family: "Public Sans", system-ui, sans-serif; box-shadow: 0 20px 60px rgba(0,0,0,.5); }
  .snd-box > header { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex: none; }
  .snd-box > header strong { font: 600 19px "Space Grotesk", "Public Sans", sans-serif; }
  .snd-box > header small { display: block; color: var(--muted); font-size: 13.5px; margin-top: 2px; }
  .snd-box > header .snd-actions { display: flex; align-items: center; gap: 10px; }
  .snd-box button { appearance: none; min-height: 44px; padding: 0 18px; background: #111a2b; color: var(--frost); border: 1px solid var(--edge); border-radius: 10px; font: 600 14.5px "Public Sans", system-ui, sans-serif; cursor: pointer; }
  .snd-box button:hover { border-color: var(--frost); }
  .snd-box button:disabled { opacity: .45; cursor: default; }
  .snd-export { position: relative; }
  .snd-export > div { position: absolute; right: 0; top: calc(100% + 6px); z-index: 5; display: flex; flex-direction: column; gap: 4px; min-width: 240px; padding: 6px; background: #111a2b; border: 1px solid var(--edge); border-radius: 14px; box-shadow: 0 14px 30px rgba(0,0,0,.45); }
  .snd-export > div[hidden] { display: none; }
  .snd-export > div button { text-align: left; background: transparent; border-color: transparent; font-weight: 500; }
  .snd-export > div button:hover { background: #16233a; border-color: transparent; }
  .snd-export > div small { color: var(--muted); font-size: 12.5px; padding: 4px 10px 2px; line-height: 1.4; }
  .snd-export > div hr { border: 0; border-top: 1px solid var(--edge); margin: 2px 4px; width: auto; }
  .snd-code { display: flex; flex-direction: column; gap: 4px; padding: 6px 10px 4px; }
  .snd-code[hidden] { display: none; }
  .snd-code strong { font-family: var(--mono, ui-monospace, monospace); font-size: 24px; letter-spacing: .18em; color: var(--accent, #7cc4ff); }
  .snd-code span { color: var(--muted); font-size: 12.5px; line-height: 1.4; }
  .snd-body { flex: 1; min-height: 0; display: grid; grid-template-columns: auto minmax(360px, 1fr); grid-template-rows: minmax(0, 1fr); gap: 14px; }
  .snd-skew { height: 100%; min-height: 0; aspect-ratio: 640 / 660; max-width: 58vw; border-radius: 12px; overflow: hidden; border: 1px solid var(--edge); background: #05080d; }
  .snd-skew canvas, .snd-hodo canvas { display: block; width: 100%; height: 100%; }
  .snd-side { min-width: 0; min-height: 0; display: flex; flex-direction: column; gap: 10px; }
  .snd-hodo { flex: 1 1 0; min-height: 180px; border-radius: 12px; overflow: hidden; border: 1px solid var(--edge); background: #05080d; }
  .snd-keys { flex: none; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; }
  .snd-key { display: flex; flex-direction: column; gap: 1px; padding: 8px 10px; background: #111a2b; border: 1px solid #1b2740; border-radius: 10px; min-width: 0; }
  .snd-key span { display: flex; justify-content: space-between; gap: 6px; font-size: 12px; color: var(--muted); }
  .snd-key em { font-style: normal; font-weight: 600; color: var(--frost); }
  .snd-key.hot em { color: #ffb38a; } .snd-key b { font: 700 20px/1.15 "Space Grotesk", "Public Sans", sans-serif; }
  .snd-key small { font-size: 11px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .snd-key.hot { background: #2a1610; border-color: #e4572e; } .snd-key.hot small { color: #f5c9b5; }
  .snd-hazard { display: inline-flex; align-items: center; gap: 10px; font-size: 14px; color: var(--muted); }
  .snd-hazard b { padding: 4px 10px; border-radius: 6px; background: #111a2b; color: var(--c); box-shadow: inset 0 0 0 1.5px var(--c); font: 700 13px "IBM Plex Mono", ui-monospace, monospace; letter-spacing: .05em; }
  .snd-tables { flex: none; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; font: 11.5px/1.4 "IBM Plex Mono", ui-monospace, monospace; }
  .snd-tables section { border: 1px solid #1b2740; border-radius: 10px; padding: 7px 10px; background: var(--panel); min-width: 0; }
  .snd-tables section.wide { grid-column: 1 / -1; }
  .snd-tables table { width: 100%; border-collapse: collapse; }
  .snd-tables th { color: var(--muted); font-weight: 600; text-align: right; padding: 0 0 2px 6px; } .snd-tables td { text-align: right; padding: 0 0 0 6px; }
  .snd-tables th:first-child, .snd-tables td:first-child { text-align: left; color: var(--muted); padding-left: 0; }
  .snd-tables dl { display: grid; grid-template-columns: 1fr auto; gap: 0 8px; margin: 4px 0 0; } .snd-tables section > dl:first-child { margin-top: 0; }
  .snd-tables dt { color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .snd-tables dd { margin: 0; text-align: right; white-space: nowrap; }
  /* Too small for one view (a phone, a short window): the parts stack and the box scrolls. */
  @media (max-width: 1100px), (max-height: 700px) {
    .snd-over { align-items: flex-start; overflow: auto; }
    .snd-box { height: auto; }
    .snd-body { display: flex; flex-direction: column; }
    .snd-skew { height: auto; width: 100%; max-width: 640px; align-self: center; }
    .snd-hodo { flex: none; aspect-ratio: 640 / 540; width: 100%; max-width: 640px; align-self: center; }
    .snd-keys { grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); }
    .snd-tables { grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); }
  }`;

let over = null, closing = null;
export function closeSounding() { over?.remove(); over = null; const done = closing; closing = null; done?.(); }

// A canvas drawn at its size on the screen (sharp on any display), redrawn when the box changes size.
function fit(canvas, draw) {
  const box = canvas.parentElement, ratio = window.devicePixelRatio || 1;
  const paint = () => { const { width, height } = box.getBoundingClientRect(); if (width < 10 || height < 10) return; canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio); canvas.dpr = ratio; draw(canvas); };
  new ResizeObserver(paint).observe(box);
  paint();
}

// Opens the view with a title, shows `load()`'s sounding in it when that arrives (a note says what failed if it
// does not). note(sounding): the line under the title. onClose: called once when it closes.
// The world date of an hour as the website writes it ({ date: "11/30/26", day: 5 }), for the exported files.
const worldDateOf = hour => { const text = dateText(hour); if (!text) return null; const [date, , day] = text.split(' '); return { date, day: Number(day) }; };

// Downloads a file made in the page.
function download({ text, type, fileName }) {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` })), a = document.createElement('a');
  a.href = url; a.download = fileName; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// The Export menu: the sounding as a spreadsheet, SHARPpy text or the High Risk file (js/forecast/soundingExport.js).
function wireExport(box, sounding, meta) {
  const holder = box.querySelector('.snd-export'), toggle = holder.querySelector('button'), menu = holder.querySelector('div');
  menu.innerHTML = EXPORT_FORMATS.map(f => `<button type="button" role="menuitem" data-format="${f.key}">${f.label}</button>`).join('')
    + '<hr><button type="button" role="menuitem" data-share="1">Send to the game</button><div class="snd-code" aria-live="polite" hidden></div>'
    + '<small>Simulated weather from the High Risk game, not a real observation.</small>';
  const codeBox = menu.querySelector('.snd-code');
  const show = open => { menu.hidden = !open; toggle.setAttribute('aria-expanded', String(open)); };
  toggle.disabled = false;
  toggle.addEventListener('click', event => { event.stopPropagation(); show(menu.hidden); });
  box.addEventListener('click', event => { if (!holder.contains(event.target)) show(false); });
  menu.addEventListener('click', async event => {
    const item = event.target.closest('button');
    if (item?.dataset.share) { event.stopPropagation(); await sendToGame(sounding, meta, codeBox, item); return; }
    const format = item?.dataset.format; if (!format) return;
    show(false);
    await loadCalendar();
    download(exportSounding(sounding, format, meta, worldDateOf));
  });
}

// "Send to the game": the server keeps the High Risk file for 30 minutes under a code (server/ShareCodes.js) that a
// player types into the Sounding Lab's import box. The code shows in the menu.
async function sendToGame(sounding, meta, codeBox, button) {
  button.disabled = true;
  codeBox.hidden = false;
  codeBox.innerHTML = '<span>Making a code…</span>';
  try {
    await loadCalendar();
    const res = await fetch('/api/sounding/share', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(soundingFile(sounding, meta, worldDateOf)) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.code) throw new Error(body.error ?? `The server said ${res.status}`);
    const until = new Date(body.expiresAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    codeBox.innerHTML = `<strong>${body.code}</strong><span>Type this into the Sounding Lab's Import box in the game. It works until ${until} (30 minutes).</span>`;
    navigator.clipboard?.writeText(body.code).then(() => { codeBox.querySelector('span').textContent += ' Copied.'; }, () => {});
  } catch (error) {
    codeBox.innerHTML = `<span>Couldn't make a code: ${String(error.message).replace(/[<>&]/g, '')}</span>`;
  } finally { button.disabled = false; }
}

// meta: what the exported files say about where the sounding is ({ xMi, yMi, site, source }).
export async function openSounding({ title, load, note = () => '', onClose = null, meta = {} }) {
  closeSounding();
  if (!document.getElementById('sndStyle')) { const style = document.createElement('style'); style.id = 'sndStyle'; style.textContent = STYLE; document.head.append(style); }
  const mine = over = document.createElement('div');
  closing = onClose;
  over.className = 'snd-over';
  over.innerHTML = `<div class="snd-box" role="dialog" aria-modal="true" aria-labelledby="sndTitle"><header><div><strong id="sndTitle"></strong><small>Loading…</small></div><div class="snd-actions"><span class="snd-hz"></span><span class="snd-export"><button type="button" aria-haspopup="true" aria-expanded="false" disabled>Export ▾</button><div role="menu" hidden></div></span><button type="button" class="snd-close">Close</button></div></header>
    <div class="snd-body"><div class="snd-skew"><canvas aria-label="Skew-T diagram"></canvas></div><div class="snd-side"><div class="snd-hodo"><canvas aria-label="Hodograph"></canvas></div><div class="snd-keys"></div><div class="snd-tables"></div></div></div></div>`;
  over.querySelector('strong').textContent = title;
  const close = over.querySelector('header .snd-close');
  close.addEventListener('click', closeSounding);
  over.addEventListener('click', event => { if (event.target === mine) closeSounding(); });
  const onKey = event => { if (event.key === 'Escape' && over === mine) closeSounding(); if (over !== mine) removeEventListener('keydown', onKey); };
  addEventListener('keydown', onKey);
  document.body.append(over);
  close.focus();
  try {
    const sounding = cleanSounding(await load());
    if (over !== mine) return;
    if (sounding.profile.length < 2) throw new Error('empty');
    const [skewT, hodograph] = mine.querySelectorAll('canvas');
    fit(skewT, c => drawSounding(c, sounding)); fit(hodograph, c => drawHodograph(c, sounding));
    const surface = sounding.context?.surface;
    mine.querySelector('header small').textContent = [surface && finite(surface.temperatureF) ? `${n(surface.temperatureF)}°F / ${n(surface.dewpointF)}°F at the ground` : '', note(sounding)].filter(Boolean).join(' · ');
    mine.querySelector('.snd-hz').innerHTML = hazardLine(sounding);
    mine.querySelector('.snd-keys').innerHTML = keyNumbers(sounding);
    mine.querySelector('.snd-tables').innerHTML = soundingTables(sounding);
    wireExport(mine, sounding, { ...meta, title, note: note(sounding) });
  } catch { if (over === mine) mine.querySelector('header small').textContent = 'No sounding is kept for this point and time.'; }
}
