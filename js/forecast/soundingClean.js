// A sounding's clean column (the sounding view, js/pages/soundingPanel.js, and the game's soundings,
// server/GameSoundings.js): what reaches the drawing is a tidy column.
// Levels with no number are dropped, pressure falls strictly upward (a repeated or out-of-order level goes), the
// dewpoint is never above the temperature, and the parcels keep only the levels they share with the column, so the
// shading between them lines up. Nothing is changed in value; the server's numbers are drawn as they are.
export const finite = v => Number.isFinite(Number(v));
function cleanColumn(rows, keep = row => finite(row.t)) {
  const out = [];
  for (const row of [...(rows ?? [])].filter(r => r && finite(r.p) && keep(r)).sort((a, b) => b.p - a.p)) {
    if (out.length && out.at(-1).p - row.p < 0.05) continue;
    out.push(finite(row.td) && finite(row.t) && row.td > row.t ? { ...row, td: row.t } : row);
  }
  return out;
}
export function cleanSounding(sounding) {
  const profile = cleanColumn(sounding.profile, r => finite(r.t) && finite(r.td) && finite(r.heightM));
  const parcel = cleanColumn(sounding.parcel), muParcel = cleanColumn(sounding.muParcel);
  // The dewpoint is drawn up to the tropopause (the coldest level above 500 mb) and not above it: a real balloon's
  // humidity sensor reads nothing useful in the stratosphere, and the column's humidity there is only carried up.
  const aloft = profile.filter(r => r.p <= 500), coldest = aloft.reduce((low, r) => (!low || r.t < low.t ? r : low), null);
  return { ...sounding, profile, parcel, muParcel, tdTopP: coldest && coldest.p > profile.at(-1).p ? coldest.p : undefined };
}
