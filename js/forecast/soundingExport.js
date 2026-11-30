// A sounding written out as a file (the sounding view's Export menu, js/pages/soundingPanel.js): the cleaned column
// the view draws (soundingPanel cleanSounding), as
//   csv      one row a level: pressure, height, temperature, dewpoint, wind (for a spreadsheet);
//   sharppy  SPC's text format that SHARPpy opens (%TITLE% / %RAW% / %END%; -9999.00 where a value is missing);
//   json     the High Risk sounding file: the levels, where and when, and the key numbers. The Sounding Lab reads
//            this one back (format "high-risk-sounding", version 1).
// The dewpoint above the tropopause is left out (missing), as the view draws it: a balloon's humidity reading means
// nothing up there. Nothing is changed in value; only rounded for the file.

export const EXPORT_FORMATS = [
  { key: 'csv', label: 'Spreadsheet (CSV)', extension: 'csv', type: 'text/csv' },
  { key: 'sharppy', label: 'SHARPpy / SPC text', extension: 'txt', type: 'text/plain' },
  { key: 'json', label: 'High Risk sounding (JSON)', extension: 'json', type: 'application/json' }
];

const finite = v => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
const round = (v, digits) => (finite(v) ? Number(Number(v).toFixed(digits)) : null);
const pad = n => String(n).padStart(2, '0');

// The levels as written: ground up, pressure falling; the dewpoint missing above the tropopause (tdTopP).
export function exportLevels(sounding) {
  return (sounding.profile ?? []).filter(r => finite(r.p) && finite(r.t)).map(r => ({
    p: round(r.p, 1), heightM: round(r.heightM, 0), t: round(r.t, 1),
    td: finite(sounding.tdTopP) && r.p < sounding.tdTopP ? null : round(r.td, 1),
    dir: round(r.dir, 0), spd: round(r.spd, 0)
  }));
}

// When it is valid, as the website writes it: { hourUtc, date: "11/30/26" or null, day, stamp: "261130/1400" }.
// worldDate: js/forecast/calendar.js worldDate (null without the locked clock).
export function validTime(sounding, worldDate = () => null) {
  const hour = Number(sounding.validHourUtc);
  if (!finite(hour)) return { hourUtc: null, date: null, day: null, stamp: '000101/0000' };
  const z = ((hour % 24) + 24) % 24 + 1e-6, hh = Math.floor(z), mm = Math.floor((z - hh) * 60), w = worldDate(hour);
  const [month, dayOfMonth, year] = w ? w.date.split('/') : ['01', '01', '00'];
  return { hourUtc: round(hour, 2), date: w?.date ?? null, day: w?.day ?? Math.floor((hour + 1e-6) / 24) + 1, stamp: `${year}${month}${dayOfMonth}/${pad(hh)}${pad(mm)}` };
}

// A safe file name: "highrisk-sounding-elm-city-261130-1400z.csv".
export function exportFileName(meta, format, time) {
  const spec = EXPORT_FORMATS.find(f => f.key === format) ?? EXPORT_FORMATS[0];
  const slug = String(meta.title ?? 'sounding').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'sounding';
  return `highrisk-sounding-${slug}-${time.stamp.replace('/', '-')}z.${spec.extension}`;
}

const csvCell = v => (v === null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));

export function toCsv(sounding, meta = {}, worldDate) {
  const time = validTime(sounding, worldDate), levels = exportLevels(sounding);
  const head = [
    `# High Risk sounding: ${meta.title ?? ''}`,
    meta.note ? `# ${meta.note}` : null,
    `# Valid ${time.date ? `${time.date} Day ${time.day} ` : ''}${time.stamp.split('/')[1]}Z (world hour ${time.hourUtc})`,
    '# Simulated weather for the High Risk game. Not a real observation.'
  ].filter(Boolean);
  const rows = levels.map(l => [l.p, l.heightM, l.t, l.td, l.dir, l.spd].map(csvCell).join(','));
  return [...head, 'pressure_mb,height_m,temperature_c,dewpoint_c,wind_direction_deg,wind_speed_kt', ...rows].join('\n') + '\n';
}

// SPC's sounding text (SHARPpy's "SPC" decoder): the title line is "<station> <YYMMDD/HHMM>".
export function toSharppy(sounding, meta = {}, worldDate) {
  const time = validTime(sounding, worldDate), levels = exportLevels(sounding);
  const v = x => (x === null ? -9999 : x).toFixed(2).padStart(10);
  const station = String(meta.station ?? 'HRSK').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4) || 'HRSK';
  return [
    '%TITLE%',
    ` ${station}   ${time.stamp}`,
    '',
    '   LEVEL       HGHT       TEMP       DWPT       WDIR       WSPD',
    '-------------------------------------------------------------------',
    '%RAW%',
    ...levels.map(l => [l.p, l.heightM, l.t, l.td, l.dir, l.spd].map(v).join(',')),
    '%END%',
    '',
    `----- High Risk (simulated, not real): ${meta.title ?? ''}${meta.note ? ` · ${meta.note}` : ''} -----`
  ].join('\n') + '\n';
}

// The High Risk sounding file: what the Sounding Lab imports.
export function soundingFile(sounding, meta = {}, worldDate) {
  const time = validTime(sounding, worldDate), p = sounding.params ?? {}, ml = p.parcels?.mixedLayer ?? {};
  const keep = obj => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== null && v !== undefined));
  return {
    format: 'high-risk-sounding', version: 1, simulated: true,
    title: meta.title ?? null, note: meta.note ?? null, source: meta.source ?? null,
    valid: keep({ hourUtc: time.hourUtc, date: time.date, day: time.day, stamp: time.stamp, initHourUtc: round(sounding.initHourUtc, 2), forecastHour: round(sounding.forecastHour, 2) }),
    place: keep({ row: sounding.row ?? null, column: sounding.column ?? null, xMi: round(meta.xMi, 1), yMi: round(meta.yMi, 1), site: meta.site ?? null }),
    surface: sounding.context?.surface ? keep({ temperatureF: round(sounding.context.surface.temperatureF, 1), dewpointF: round(sounding.context.surface.dewpointF, 1), pressureMb: round(sounding.context.surface.pressureMb, 1) }) : null,
    tropopauseMb: round(sounding.tdTopP, 1),
    units: { p: 'mb', heightM: 'm above sea level', t: 'C', td: 'C', dir: 'deg (from)', spd: 'kt' },
    levels: exportLevels(sounding),
    key: keep({
      mlcape: round(ml.cape ?? p.mlcape, 0), mlcin: round(ml.cin ?? p.mlcin, 0), sbcape: round(p.sbcape, 0), mucape: round(p.mucape, 0), lclM: round(ml.lclAglM ?? p.lclAglM, 0),
      srh01: round(p.srh01, 0), srh03: round(p.srh03, 0), shear06Kt: round(p.shear06, 0), stp: round(p.stp, 2), scp: round(p.scp, 2), vtp: round(p.vtp, 2),
      hazard: sounding.display?.hazardType ?? null
    })
  };
}

export function exportSounding(sounding, format, meta = {}, worldDate) {
  const spec = EXPORT_FORMATS.find(f => f.key === format);
  if (!spec) throw new Error(`no export format ${format}`);
  const text = format === 'csv' ? toCsv(sounding, meta, worldDate) : format === 'sharppy' ? toSharppy(sounding, meta, worldDate) : JSON.stringify(soundingFile(sounding, meta, worldDate), null, 1) + '\n';
  return { text, type: spec.type, fileName: exportFileName(meta, format, validTime(sounding, worldDate)) };
}
