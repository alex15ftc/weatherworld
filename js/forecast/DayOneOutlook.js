// The convective outlooks for Days 1 to 3, laid out as the Storm Prediction Center lays out its
// own (as changed in March 2026):
//   - the chance of each hazard within 10 miles of a point (RISK_RADIUS_MILES), given only at fixed contour
//     levels (tornado 2, 5, 10, 15, 30, 45, 60%; wind 5 to 90%; hail 5 to 60%), never as an
//     exact figure; Day 3 gives one chance, of any severe weather (5 to 60%);
//   - conditional intensity groups (CIG1 to CIG3; two for hail), hatched over the chances:
//     how strong the severe weather is expected to be where it happens;
//   - the categorical outlook, from the chance and the intensity group together, through the
//     centre's own tables;
//   - a general thunderstorm area, where the chance of thunderstorms is 10% or more;
//   - a written discussion.
// Day 1 is the outlook day in progress (12Z to 12Z), Day 2 the next, Day 3 the one after.
// Day 1 is updated every 6 hours, Day 2 every 12 and Day 3 every 24 (OUTLOOK.updateHours).
//
// It is a forecast, not a look at the answer. The world is copied at issue time and run ahead
// several times over (the members). Each member starts from the same atmosphere with its own
// errors in it (ensemblePerturbation.js): how fast its systems travel, the weather far
// upstream, and over the map the cap, the moisture coming back and the lift that starts storms;
// its storms also take their chances differently. What the members agree on becomes a high
// chance; what only some of them do, a lower one, and a level is drawn only where enough of them
// agree (OUTLOOK.agreement). The day that then happens is one more such draw. One run of the
// members serves every day it reaches: each member reports each outlook day separately.
import v8 from 'node:v8';
import { RISK_RADIUS_MILES } from './spcOutlookRules.js';
import { AtmosphereWorld } from '../world/AtmosphereWorld.js';
import { isCompactCells, decodeCells } from '../world/compactCells.js';
import { captureTruth, aggregateTruth, practicallyPerfectChance, practicallyPerfectExpected, diskOffsets, CHANCE_FIELDS, countTornadoes } from '../verification/truth.js';
import { expectedTornadoGrids, addExpectedTornadoes, addOngoingTornadoes, chanceWithin } from './expectedHazards.js';
import { contourRings, softenArea, tidyRanks, dropSlivers } from './contourShapes.js';
import { timingErrorMs, perturbUpstream, perturbMesoscale, mesoscaleShare, flowDisagreement, flowSpreadFactor, FLOW, TIMING, UPSTREAM } from './ensemblePerturbation.js';
import { diagnoseInitiation } from '../storms/InitiationEngine.js';
import { updraftHelicity } from './ShortRangeModel.js';
import { CALIBRATION, CIG_SHARE, CIG_ENVIRONMENT, calibrateChance } from './outlookCalibration.js';
import { WORLD_RISK_ORDER, WORLD_RISK_LABELS, WORLD_HAZARDS, WORLD_MAX_CIG, CIG_MEANING, PROBABILITY_LEVELS, probabilityLevel, worldCategory, worldCategoryFromHazard, drawnCig, contourCigAreas, highestCigAt, CIG_TIERS } from './worldRiskCategories.js';

export const OUTLOOK = Object.freeze({
  members: 8, stepHours: 0.5, dayStartUtc: 12,
  // Cheap runs each member carries on the days it runs with storms (runOutlookMemberSet): Day 1 is
  // 8 full + 24 cheap, Day 2 4 + 12. (2026-10-28, the user's request for more runs per outlook.)
  cheapPerMember: 3,
  // The day's highest category anchored to the runs' own (2026-12-12): each run's day (full and cheap), judged as the real
  // day is judged, has a highest category; their median (anchor.share of the way up) is what the outlook's highest category is
  // brought to. Down by the cap (maxCategory); up by lifting the hazard that needs it least, by the least factor up to
  // anchor.liftMax that brings anchor.minShare of the map to that category, each place's chance raised in proportion to its
  // share of the hazard's peak (anchor.power). (The least factor that reached it anywhere drew a one-cell Moderate.) On the
  // 15 Day 1s of seeds 41-45 the full runs' median category was right on 60% of days and the issued outlook on 33%:
  // averaging runs whose storms fall in different places flattens a big day's peak, and one run's violent tornado can
  // hatch a modest one. Scored on 30 Day 1s (seeds 41-50 x 3; the lift settings tuned on 41-45): right 47% -> 57%, within one
  // category 97% -> 100%, too high / too low 20 / 33% -> 23 / 20%; the full runs alone also 57%, within one 97%.
  // (Day 2's 4 runs' median was right on 30%, against 60% issued: not anchored.)
  anchor: { day1: { share: 0.5, liftMax: 3, power: 1, minShare: 0.04 } },
  // The outlooks, how often each is issued afresh (hours, counted from 12Z), and what each
  // gives a chance of.
  days: ['day1', 'day2', 'day3'],
  updateHours: { day1: 6, day2: 12, day3: 24 },
  // When each is issued (hours UTC), as the Storm Prediction Center issues them (2026-10-20; until
  // then every 6, 12 and 24 hours from 12Z): Day 1 at 06, 13, 1630, 20 and 01Z, Day 2 at 06 and
  // 1730Z, Day 3 at 0730 and 1930Z. An outlook issued less than leadHours before 12Z is for the
  // day that starts then (the 06Z Day 1 is for the coming 12Z-12Z day, as the centre's is).
  // (2026-11-09, the user's choice: Day 3 is issued with Day 2, at 06 and 1730Z, from the same runs.
  // Its members are Day 2's, which already run to the end of Day 2; at its own times they ran the
  // two days before it again, 32% of the outlooks' work. Each time picks the same days as before.)
  issueTimesUtc: { day1: [1, 6, 13, 16.5, 20], day2: [6, 17.5], day3: [6, 17.5] }, leadHours: 6.5,
  // The most a day this far ahead is given, as the centre keeps its Day 2 and Day 3 (a High on
  // Day 2 has been issued only a handful of times), and how far one issue may raise the category
  // from the last for the same day (one step), until the day is under way (issues from
  // nowcastAfterHours into the day are free: the weather is happening).
  // (Day 2 'MDT' and Day 3 'ENH' until 2026-11-07, the user's choice: the centre has issued High on Day 2 a few times, and its Day 3
  // does issue Moderate, from 60% any severe with hatching.)
  leadCaps: { day2: 'HIGH', day3: 'MDT' }, nowcastAfterHours: 4, updateAfterHours: 3,
  // How long an issue takes to reach the players, in world hours: an outlook issued inside its own day (the Day 1
  // updates) is valid from its issue time plus this, and its runs do not count the storms of those first hours (they
  // still run them), so it is not made from weather that is over before anyone can read it (2026-11-17, the owner's
  // request: a late update caught the back end of a waning threat and called it more potent). Measured on the live
  // server, as world hours of delay per hour the runs cover: the 06Z issue (Day 1 runs of 30 h) went out 1.57 h after
  // its start on 2026-11-17, about 0.05; so 01Z (11 h) waits ~0.6 h, 13Z (23 h) ~1.2 h. Outlooks for a day still to
  // come start at the day's start, after the delay anyway.
  publishDelayPerHour: 0.05,
  // ...and an issue made before its day (the 06Z, its Day 1 from 12Z) leaves out its first 1.5 h, as long as it took
  // on the live server (the owner's choice, 2026-11-17). Its outlooks start at 12Z, so they read the same hours.
  beforeDaySkipHours: 1.5,
  // Continuity: the share of the last issue for the same day that each new one keeps, in the
  // runs' average chances, before the day is under way and after (forecasters weigh their last
  // outlook against new guidance and follow the weather once it is happening). (2026-10-20: each
  // issue stood on its own runs, and a Day 1 went ENH, SLGT, SLGT, ENH, SLGT through one day; the
  // one-step rule above holds only rises.)
  continuity: { before: 0.35, underWay: 0.2 },
  // The share of the members that go into each day's outlook (8, 4 and 4), and the share that run that
  // day with their storms (stormShare): all of them for Day 1, half for Day 2, none for Day 3. The Day 2
  // runs go on to Day 3 with the atmosphere alone, and Day 3 comes from the ingredients for storms (see
  // INGREDIENTS). (2026-10-24, the user's request: Day 3 was two runs with their storms to 60 hours and
  // right on 33-50% of days. A day of atmosphere alone takes about 8 s against 14 s with storms, so four
  // such runs cost about what the two did.)
  memberShare: { day1: 1, day2: 0.5, day3: 0.5 },
  // 2026-11-14 (the owner's choice; TECH_DECISIONS.md): the Day 2 storm runs keep their storms through Day 3 again.
  // On 30 unseen mornings (seeds 41-50) Day 3's issued Brier skill went -5 -> +10 and its Enhanced-or-more CSI .11 -> .47, but
  // its highest category was right on 10% of days (40% from the ingredients): Enhanced nearly every day, Moderate never
  // (CIG_SHARE.day3 was fitted to the ingredients). 21% more run time.
  stormShare: { day1: 1, day2: 0.5, day3: 0.5 },
  // A day made from fewer runs has its chances spread out to make up for the runs it lacks:
  // each run's weather is taken to stand for what could happen this far around it (km, for a
  // day with half the runs; none with all of them, 1.7 times as far with a quarter).
  spreadKm: 40,
  hazards: { day1: WORLD_HAZARDS, day2: WORLD_HAZARDS, day3: ['severe'] },
  // The general thunderstorm area: this chance (0-1) of a thunderstorm within RISK_RADIUS_MILES.
  thunderShare: 0.1,
  // A higher risk only where the runs agree (agenda step 11; the user's rule, 2026-10-16): a
  // contour level is drawn at a place only where this share of the runs had the hazard near it
  // (their own chance there at least the hazard's lowest level), from the lowest level's share
  // to the highest's, in even steps between. Where the runs disagree, the chances that one or
  // two strong runs would raise stay at the lower levels the others allow.
  agreement: [0.125, 0.75],
  // The same for the intensity groups, from the first group to the highest a hazard has: they
  // say how strong the weather will be where it happens, which needs most of the runs behind it.
  // (2026-10-28, the user's choice, with the higher category tables: [0.5, 0.75] to [0.625, 0.875].)
  groupAgreement: [0.625, 0.875],
  // ...except on a day at least highRunShare of whose runs each made a High day of their own: the top
  // levels and groups then need no more than that share of the runs (2026-10-24, the user's choice: the
  // runs' mean peak is lower than any one day's, and High was issued on 4% of 100 mornings against 13%
  // verified, while the areas at Enhanced and Moderate or more matched).
  highRunShare: 0.875,   // (0.75 until 2026-10-28)
  // The share of the runs each category needs (2026-10-24, chosen with the user): a contour level needs
  // that of the category it makes with the first intensity group (worldCategoryFromHazard at CIG1), so a
  // level asks for as much agreement as what it stands for: Marginal one run in eight, Slight two,
  // Enhanced three, Moderate five and High six, the Storm Prediction Center's care rising with the
  // stakes (Moderate was issued on 44% of 100 mornings against 30% verified, Enhanced on 14% against 24%).
  // In place of OUTLOOK.agreement's even steps when no agreement is given.
  // 2026-10-28 (the user's choice, with the higher category tables of worldRiskCategories.js): every category
  // needs one run in eight more than before, so the forecast must be surer before it draws one: Marginal two runs,
  // Slight three, Enhanced four, Moderate six and High seven.
  categoryAgreement: { MRGN: 0.25, SLGT: 0.375, ENH: 0.5, MDT: 0.75, HIGH: 0.875 },
  // How the runs' chances are put together (docs/research/OUTLOOKS-MDS-WATCHES.md I2 and I3, 2026-11-05).
  //   expected: each run's tornado chance from the tornadoes its storms were expected to put down (expectedHazards.js),
  //     not from the ones its draws happened to make.
  //   method 'pp': the average of the runs' practically perfect chances (each already smoothed 120 km), spread out
  //     by spreadFor(day); 'nmep': the share of the runs with the hazard within RISK_RADIUS_MILES (each run's chance
  //     of it, from its reports or its expected tornadoes), smoothed once by sigmaKm[day], as HREF's neighbourhood
  //     ensemble probabilities are made. A day with no sigmaKm entry (Day 3, from the ingredients) stays 'pp'.
  //   The run-agreement gates (agreement, categoryAgreement) still count the runs by their practically perfect chances.
  // Measured 2026-11-06 (fit seeds 1-30, 84 mornings; unseen 41-50, 30 mornings; section 7 of the research report):
  //   - expected: no gain (tornado Brier skill recalibrated 18% either way on Day 1): with 32 runs the draws already
  //     average out; where rotating storms are is what differs between runs. Off; the runs still carry expected grids.
  //   - 'nmep': far sharper chances (unseen Day 1 calibrated Brier skill wind 39 -> 43-47%, hail 45 -> 49-53%), but the
  //     categories then run high (Day 1 right 63% -> 33-53%), because they are verified against the practically
  //     perfect chance, whose 120 km smoothing makes it a low, under-confident 10-mile chance (truth.js PP_SIGMA_KM).
  //     Kept 'pp' until the user decides whether the truth's smoothing shrinks with the radius.
  ensemble: { expected: false, method: 'pp', sigmaKm: {} },
  // The chance each contour level needs before it counts for the category (2026-11-06, for the user's I3 question;
  // docs/research/OUTLOOKS-MDS-WATCHES.md section 8): { day1: { hail: { 5: 6, 15: 19, ... }, ... }, day2: ... }. The map's
  // contours and the chances shown stay as they are; only the category read from them asks for more. null: each level
  // counts at its own value, as the centre's tables say. Fitted for method 'nmep' (outlookCalibration.js CATEGORY_CUTOFFS_NMEP) and
  // only meant with it; off by default, as 'nmep' is.
  categoryCutoffs: null,
  // The share of an area's severe weather that must be significant for a run's own group there, for runs made from the
  // ingredients (where it differs from the verification's, CIG_BOUNDS). Day 3's runs carry chances of significant severe from the ingredients, not reports, and their
  // share runs higher than the reports' (seeds 1-20, 2026-11-07: 0.15-0.54 in the core, 0.36-0.54 where CIG1 verified), so a
  // run gives CIG1 from 0.45 (fit-new: Day 3 right 48 -> 52%, too high 10%; from 0.3, too high 23%).
  ingredientCigBounds: { day3: { severe: [0.45, 0.45] } },
  // The hand-set gates over the calibrated chance, each switchable for scoring (scripts/outlook-verify.mjs OUTLOOK_GATES; 2026-11-14):
  // agreement, the share of runs each level needs (categoryAgreement); guard, the calibration's one-level limit and its guarded
  // top levels (outlookCalibration.js GUARD_LEVEL); highRun, the easing of both on days most runs made High (highRunShare).
  // All three off since 2026-11-14 (30 unseen mornings, seeds 41-50, re-scored from one archive): with them off the issued
  // Brier skill rose on every hazard and day (Day 1 tornado 14->18, wind 32->38, hail 39->41; Day 2 hail 20->28), Day 1's
  // highest category was right on 63% of days (53% with them), too low 7% (37%), too high 30% (10%: almost all one category);
  // Day 3's issued skill -17 -> -6. highRun changed nothing; guard made most of the difference, agreement only Day 3's.
  // Watch High's false alarms (forecast on 27% of days, verified on 17%) on the live scoreboard.
  gates: { agreement: false, guard: false, highRun: false },
  // Caution at longer leads: each day's calibrated chance times this (2026-11-14, the owner's wish that Day 2 and Day 3 lean
  // low, as the Storm Prediction Center's do, rather than be right on average). The maps and the categories both read lower.
  // On 80/60/40 unseen days (seeds 41-60): Day 1 x0.9 took High from 15% to 7.5% of days (verified 10%) and the day right from
  // 69% to 73%; Day 2 x0.75 (with its tornado hatch at 2 of 4 runs) misses low 40% and high 14% of days, High 3% (verified 7%);
  // Day 3 x0.65 is Slight on 30% of days and Enhanced 70%, too high 10%, and its Brier skill rose 9 -> 13.
  // 2026-11-16 (owner): Day 2 and Day 3 raised to 0.9. On 30 mornings (seeds 41-50, rescored from saved runs) Day 3 at
  // 0.65 drew Enhanced+ over 8% of the map against 21% verified and was too low on 60% of days; at 0.9 15%, the day right
  // 30 -> 50%, Enhanced+ CSI 0.25 -> 0.34 (1.0 matched the area but left the calibrated chances no skill). Day 2 at 0.9:
  // Enhanced+ 14 -> 19% (20% verified), right 35 -> 50%, too high 5% either way, CSI 0.54 -> 0.60.
  // 2026-11-16 later (owner): Day 3 back to 0.65, Day 2 kept at 0.9. Those numbers were the 11-14 weather; on new runs of the
  // engine at 40ce207 (quieter: 13.8 tornadoes a day against 19.3 on the same seeds; 40 Day 3s, seeds 41-60,
  // data/outlook-archive/2026-11-16-40ce207) Day 3 at 0.9 drew Enhanced+ over 37% of the map against 17.5% verified, its 30%
  // and 45% areas verified 20% and 32%; at 0.65 23% of the map, 32% and 45.5%, right 37.5 -> 40%, too high 30 -> 22.5%, Brier
  // skill 4 -> 9.5. Day 2 at 0.9 held: its 45% areas verified 44-45% (53-54% at 0.75).
  caution: { day1: 0.9, day2: 0.9, day3: 0.65 },
  // How the issued areas are tidied before they are drawn (contourShapes.js tidyRanks; 2026-11-14, the user's request: no small
  // islands, no two risk borders touching). A contour level's or category's piece smaller than minSqMi goes, and a hole that
  // small is filled; each category from Marginal up is ringed by at least gapCells of the one below (Marginal by general
  // thunderstorms). The text, the maps and the verification all read the tidied areas.
  tidy: { minSqMi: 1600, gapCells: 1 },
  levels: PROBABILITY_LEVELS
});
const rank = category => WORLD_RISK_ORDER.indexOf(category);
const quantile = (values, q) => { const v = values.filter(Number.isFinite).sort((a, b) => a - b); return v.length ? v[Math.min(v.length - 1, Math.floor(q * (v.length - 1)))] : 0; };

// How many of `members` runs go into a day's outlook.
export function membersFor(day, members = OUTLOOK.members) { return Math.max(1, Math.round(members * OUTLOOK.memberShare[day])); }
// How many of them run that day with their storms.
export function stormMembersFor(day, members = OUTLOOK.members) { return Math.round(members * (OUTLOOK.stormShare[day] ?? 1)); }
// How many days from a run's start (lead: the part-day before Day 1, when there is one) it runs with its storms.
export function stormDaysFor(member, members = OUTLOOK.members, lead = 0) { return lead + OUTLOOK.days.filter(day => member < stormMembersFor(day, members)).length; }

// A day without storms in a run: where storms would start and how severe they could be. Each hour,
// a place adds the rate at which storms would start there (InitiationEngine's diagnoseInitiation: lift
// against inhibition) times how severe one could get: none below capeJkg[0] of MLCAPE, all of it from
// capeJkg[1], scaled from severeShareWeakShear at shearKt[0] of 0-6 km shear to all of it from
// shearKt[1]. Summed within RISK_RADIUS_MILES over the day, that is the number of severe storms to expect near
// it, and its chance is that of at least one (the outlook's calibration then sets what it is worth).
// Thunder is the same without the severity, from thunderShare.
// (capeJkg [250, 2500] to [200, 1900] on 2026-10-26: the sounding's CAPE fell by about a quarter when its heights and mixed
// layer were corrected, and Day 3 was then too low on 63% of days.)
// The significant and intense tiers of Day 3's any severe (2026-11-07, so that Day 3 can be hatched): the share of a place's
// severe storms whose weather is significant grows with the composite indices forecasters read for it, the larger of the
// significant tornado parameter (STP, the sounding's own) and a quarter of the supercell composite (SCP = MUCAPE/1000 x
// 0-3 km SRH/50 x 0-6 km shear/20 m/s; SCP 4 marks the environments of significant hail and wind from supercells):
// share x (1 - exp(-index / scale)): a seventh of them at index 1, a quarter at 2 and over a third at 4. The intense tier the same with
// a larger scale.
const INGREDIENTS = { capeJkg: [200, 1900], shearKt: [25, 50], severeShareWeakShear: 0.35, thunderShare: 0.5, significant: { share: 0.5, scale: 3 }, intense: { share: 0.3, scale: 6 } };
// The environment's own signal for significant hail and wind (2026-11-08), each run's highest over its day at every cell, so that
// the intensity groups of hail and wind can weigh it with the runs' own reports (outlookCalibration.js CIG_ENVIRONMENT):
//   hail: SPC's significant hail parameter, SHIP = MUCAPE x MU mixing ratio (11-13.6 g/kg) x 700-500 mb lapse rate x -T500 (to
//     -5.5 C) x 0-6 km shear (7-27 m/s) / 42e6, scaled down below 1300 J/kg, below 5.8 C/km and where the freezing level (here the
//     wet-bulb zero) is under 2400 m (SPC mesoanalysis help; sounding.js diagnoseSoundingDisplay). The ground's mixing ratio
//     stands for the most unstable parcel's.
//   wind: SPC's derecho composite, DCP = DCAPE/980 x MUCAPE/2000 x 0-6 km shear/20 kt x 0-6 km mean wind/16 kt (Evans and Doswell
//     2001; SPC mesoanalysis help), the mean wind from the 850, 700 and 500 mb winds.
export function significantHailParameter(cell) {
  const s = cell.derived?.sounding ?? {}, mucape = Math.max(0, Number(s.mucape) || 0), lapse = Number(s.lapseRate700500) || 0, t500 = Number(cell.levels?.[500]?.temperature);
  if (!(mucape > 0) || !(lapse > 0) || !Number.isFinite(t500)) return 0;
  const dewC = ((Number(cell.surface?.dewpoint) || 0) - 32) * 5 / 9, pressure = Number(cell.surface?.pressure) || 1000, e = 6.112 * Math.exp(17.67 * dewC / (dewC + 243.5));
  const mixing = 622 * e / Math.max(1, pressure - e), shearMs = (Number(s.shear06) || 0) * 0.514444, freezing = Number(s.wetBulbZeroAglM);
  let ship = mucape * Math.min(13.6, Math.max(11, mixing)) * lapse * -Math.min(t500, -5.5) * Math.min(27, Math.max(7, shearMs)) / 42e6;
  if (mucape < 1300) ship *= mucape / 1300;
  if (lapse < 5.8) ship *= lapse / 5.8;
  if (Number.isFinite(freezing) && freezing < 2400) ship *= Math.max(0, freezing) / 2400;
  return Math.max(0, ship);
}
export function derechoCompositeParameter(cell) {
  const s = cell.derived?.sounding ?? {}, dcape = Math.max(0, Number(cell.derived?.dcape) || 0), mucape = Math.max(0, Number(s.mucape) || 0), shear = Math.max(0, Number(s.shear06) || 0);
  let u = 0, v = 0, count = 0;
  for (const level of [850, 700, 500]) { const l = cell.levels?.[level]; if (!l || !Number.isFinite(l.windSpeed)) continue; const d = (Number(l.windDirection) || 0) * Math.PI / 180; u -= l.windSpeed * Math.sin(d); v -= l.windSpeed * Math.cos(d); count++; }
  const meanKt = count ? Math.hypot(u, v) / count : 0;
  return (dcape / 980) * (mucape / 2000) * (shear / 20) * (meanKt / 16);
}

// The composite index of a cell (see INGREDIENTS).
function severeComposite(cell) {
  const s = cell.derived?.sounding ?? {}, stp = Math.max(0, Number(cell.derived?.stp) || 0);
  const scp = Math.max(0, (Number(s.mucape) || 0) / 1000) * Math.max(0, (Number(s.srh03) || 0) / 50) * Math.max(0, (Number(s.shear06) || 0) * 0.514444 / 20);
  return Math.max(stp, scp / 4);
}
const ramp01 = (value, low, high) => Math.max(0, Math.min(1, ((Number(value) || 0) - low) / (high - low)));

// A day's record of the ingredients for storms on n cells. tornado: also the tornadoes among the severe storms and
// their strength tiers (the long range model's tornado guide; see TORNADO_GUIDE); the outlooks keep only the four sums.
export function freshIngredients(n, { tornado = false } = {}) {
  const grids = { starts: new Float64Array(n), severe: new Float64Array(n), significant: new Float64Array(n), intense: new Float64Array(n) };
  if (tornado) for (const field of TORNADO_GUIDE_FIELDS) grids[field] = new Float64Array(n);
  return grids;
}
// The long range model's tornado guide (2026-11-18, the owner's request; an admin's guide on the model page, not an
// issued outlook, and not fitted: no outlook or storm reads it). The tornadoes among a place's severe storms are the
// share the significant tornado parameter (STP) gives, as forecasters read it: none without a tornado environment,
// never more than half; and of those tornadoes, the share reaching each strength tier (EF2+, EF3+, EF4+, the
// verification's tornadoSig, tornadoExtreme, tornadoViolent) grows with STP too, more slowly for each tier. Each
// is top x (1 - exp(-STP / scale)).
export const TORNADO_GUIDE = Object.freeze({ tornado: { top: 0.5, scale: 2 }, tornadoSig: { top: 0.5, scale: 4 }, tornadoExtreme: { top: 0.5, scale: 8 }, tornadoViolent: { top: 0.15, scale: 12 } });
const TORNADO_GUIDE_FIELDS = Object.keys(TORNADO_GUIDE);
const guideShare = (field, stp) => TORNADO_GUIDE[field].top * (1 - Math.exp(-Math.max(0, stp) / TORNADO_GUIDE[field].scale));

// One step (dt hours) of the ingredients for storms (see INGREDIENTS) added at every cell of the world.
export function addIngredients(world, ingredients, dt) {
  const { starts, severe, significant, intense } = ingredients, { significant: sg, intense: ix } = INGREDIENTS, tornado = Boolean(ingredients.tornado);
  world.forEachCell((cell, x, y) => {
    const start = diagnoseInitiation(cell), rate = start?.canStart ? start.ratePerHour * dt : 0;
    if (!(rate > 0)) return;
    const k = y * world.width + x, sounding = cell.derived?.sounding ?? {};
    const severity = ramp01(sounding.mlcape, INGREDIENTS.capeJkg[0], INGREDIENTS.capeJkg[1]) * (INGREDIENTS.severeShareWeakShear + (1 - INGREDIENTS.severeShareWeakShear) * ramp01(sounding.shear06, INGREDIENTS.shearKt[0], INGREDIENTS.shearKt[1]));
    starts[k] += rate; severe[k] += rate * severity;
    const index = severeComposite(cell);
    significant[k] += rate * severity * sg.share * (1 - Math.exp(-index / sg.scale)); intense[k] += rate * severity * ix.share * (1 - Math.exp(-index / ix.scale));
    if (tornado && severity > 0) {
      const stp = Math.max(0, Number(cell.derived?.stp) || 0), tornadoes = rate * severity * guideShare('tornado', stp);
      ingredients.tornado[k] += tornadoes;
      for (const field of TORNADO_GUIDE_FIELDS.slice(1)) ingredients[field][k] += tornadoes * guideShare(field, stp);
    }
  });
}

// The sum of a field over the cells within so many miles of each cell (RISK_RADIUS_MILES unless given).
function sumsWithin(world, field, miles = RISK_RADIUS_MILES) {
  const { width, height } = world, reach = miles / world.cellSizeMiles, r = Math.ceil(reach), out = new Float64Array(width * height);
  for (let i = 0; i < out.length; i++) {
    const x = i % width, y = Math.floor(i / width); let sum = 0;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { if (dx * dx + dy * dy > reach * reach) continue; const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < width && yy < height) sum += field[yy * width + xx]; }
    out[i] = sum;
  }
  return out;
}
// A day without storms as an outlook member: its chances from the ingredients summed within RISK_RADIUS_MILES.
export function ingredientDay(world, ingredients) {
  const n = world.width * world.height, near = Object.fromEntries(['starts', 'severe', 'significant', 'intense'].map(key => [key, sumsWithin(world, ingredients[key])]));
  const chance = Object.fromEntries(CHANCE_FIELDS.map(field => [field, new Float32Array(n)])), reports = Object.fromEntries([...CHANCE_FIELDS, 'severe', 'severeSig', 'severeExtreme'].map(field => [field, new Uint8Array(n)])), thunder = new Uint8Array(n);
  chance.severe = new Float32Array(n); chance.severeSig = new Float32Array(n); chance.severeExtreme = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    chance.severe[i] = 100 * (1 - Math.exp(-near.severe[i]));
    chance.severeSig[i] = 100 * (1 - Math.exp(-near.significant[i])); chance.severeExtreme[i] = 100 * (1 - Math.exp(-near.intense[i]));
    thunder[i] = 1 - Math.exp(-near.starts[i]) >= INGREDIENTS.thunderShare ? 1 : 0;
  }
  return { width: world.width, height: world.height, cellMiles: world.cellSizeMiles, chance, reports, thunder, fromIngredients: true };
}

// The long range model's tornado chances for one storm day (2026-11-18, the owner's request; admin only, drawn as
// the ensemble's on the model page): the chance (percent, whole numbers) of a tornado within 25 miles of each cell,
// and of an EF2+, EF3+ and EF4+ one, from the day's expected tornadoes (TORNADO_GUIDE) summed within 25 miles:
// 1 - exp(-their sum). Raw, as the run has them: no outlook's calibration.
export const TORNADO_GUIDE_MILES = 25;
export { TORNADO_GUIDE_FIELDS };
// The expected tornadoes (each tier) within 25 miles of each cell, so far in the day: what the chances are made of
// (the model page steps through them, as the ensemble's run totals; 2026-11-18).
export function tornadoNearSums(world, ingredients) {
  return Object.fromEntries(TORNADO_GUIDE_FIELDS.map(field => [field, Float32Array.from(sumsWithin(world, ingredients[field], TORNADO_GUIDE_MILES))]));
}
// A chance (percent, whole numbers) from expected counts: 1 - exp(-count).
export const chanceOfCount = count => Math.round(100 * (1 - Math.exp(-Math.max(0, count))));
export function tornadoGuide(world, ingredients) {
  const near = tornadoNearSums(world, ingredients);
  return { width: world.width, height: world.height, chance: Object.fromEntries(Object.entries(near).map(([field, sums]) => [field, Uint8Array.from(sums, chanceOfCount)])) };
}

// How far a day's chances are spread out (km): see OUTLOOK.spreadKm.
export function spreadFor(day) { return OUTLOOK.spreadKm * Math.sqrt(1 / OUTLOOK.memberShare[day] - 1); }

// A field on the map smoothed with a Gaussian of the given width (cells); the map edge is not
// treated as empty country.
function spreadOut(field, width, height, sigma) {
  if (!(sigma > 0)) return field;
  const reach = Math.ceil(3 * sigma), kernel = Array.from({ length: 2 * reach + 1 }, (_, k) => Math.exp(-((k - reach) ** 2) / (2 * sigma * sigma)));
  const pass = (from, along, count, lines) => {
    const out = new Float32Array(from.length);
    for (let line = 0; line < lines; line++) for (let k = 0; k < count; k++) {
      let sum = 0, weight = 0;
      for (let d = -reach; d <= reach; d++) { const j = k + d; if (j < 0 || j >= count) continue; sum += kernel[d + reach] * from[along ? line * width + j : j * width + line]; weight += kernel[d + reach]; }
      out[along ? line * width + k : k * width + line] = sum / weight;
    }
    return out;
  };
  return pass(pass(field, true, width, height), false, height, width);
}

// Hours from an hour (UTC, any day) to the end of its outlook day (the next 12Z).
export function hoursToDayEnd(hourUtc, dayStartUtc = OUTLOOK.dayStartUtc) {
  const into = (((hourUtc - dayStartUtc) % 24) + 24) % 24;
  return 24 - into;
}

// A saved world from its bytes, ready for one member. Each member needs its own: the arrays
// that come out of v8.deserialize can share memory with the bytes they were read from, and a
// member advances them in place, so a second member read from the same bytes would start
// from wherever the first one left off.
// (A copy of the bytes is read, never the shared bytes themselves: the typed arrays read back would be
// views of them, written to by every thread. Cells in the compact form are rebuilt as they were.)
export function stateFromBytes(bytes) {
  const state = v8.deserialize(Buffer.from(bytes));
  if (isCompactCells(state?.world?.cells)) state.world.cells = decodeCells(state.world.cells);
  return state;
}

// One member: the saved world run ahead with its storms' chances drawn afresh, reported one
// outlook day at a time (the first is what is left of the day in progress; a new one starts
// at each 12Z). `state` must be this member's own copy (see stateFromBytes).
// placesFor(world): the towns its hail and wind reports are made from (server/CountyLayer.js), so
// that a run's hail and wind are reports, as the outlook is verified; without it, the storms' cores.
// The flow factor of an issue (FLOW), kept for the other runs of the same issue.
const flowFactors = new Map();
function flowFactorFor(key, model, centre) {
  if (!(FLOW.exponent > 0)) return 1;   // (off: nothing to work out)
  if (!flowFactors.has(key)) { if (flowFactors.size > 64) flowFactors.clear(); flowFactors.set(key, flowSpreadFactor(flowDisagreement(model, centre, undefined, `flow|${key}`))); }
  return flowFactors.get(key);
}

export function runOutlookMemberDays(state, member, hours, options = {}) { return runOutlookMemberSet(state, member, hours, { ...options, cheapRuns: 0 }).days; }

// A member and the cheap runs it carries (cheapRuns of them): { days, cheap: [days, ...] }. A cheap
// run is a storm layer of its own (its own storms and its own chances, seeded apart) moved through
// this member's air each step; it does not change that air (its outflow and stabilisation are not
// put back), so it costs about a twentieth of a full run. It reports the days this member runs
// with storms, and none after. (2026-10-28: tmp/ens tests, 8 seeds: 8 full runs + 24 cheap scored
// like 32 full runs for severe weather and tornadoes, at about 15% more than the 8 alone; cheap runs
// on air without the host's storms scored worse, so the host keeps its storms and its outflow.)
// onProgress({ index, day, cheap }): when given, each outlook day is sent as soon as this member and its cheap
// runs have closed it (cheap: each cheap run's day, or null past its storm days), so an outlook can be issued
// once every member has its day, not when the longest run ends (2026-11-16, the owner's request); the set then
// returns { days: [], cheap: [], streamed: true }.
// The world hours an issue inside its day leaves out before it is valid (OUTLOOK.publishDelayPerHour), in whole
// OUTLOOK.stepHours, never reaching its day's end.
export function publishDelayHours(hoursToEnd) {
  const step = OUTLOOK.stepHours, most = hoursToEnd - step;
  return Math.max(0, Math.min(most, Math.round(((OUTLOOK.publishDelayPerHour ?? 0) * hoursToEnd) / step) * step));
}

// skipHours: the first hours run but not counted (OUTLOOK.publishDelayHours for an issue inside its day): the first
// day starts after them. A whole number of OUTLOOK.stepHours, less than the hours to the first day's end.
export function runOutlookMemberSet(state, member, hours, { timingSpreadMs, upstreamShare, mesoscale, placesFor, stormDays = Infinity, cheapRuns = 0, onProgress = null, skipHours = 0 } = {}) {
  const atmosphere = AtmosphereWorld.restore(state);
  if (!atmosphere) throw new Error('the saved world is from another layout');
  const places = placesFor?.(atmosphere.world) ?? null;
  const world = atmosphere.world, n = world.width * world.height, total = () => world.stormEngine?.totalTornadoes ?? 0;
  world.evolution = { ...(world.evolution ?? {}), config: { ...(world.evolution?.config ?? {}), seed: `${state.seed}|outlook|${member}` } };
  // No radar is drawn from a forecast run, so its storms keep no picture of themselves; and it
  // is not held to the last digit, so its large-scale model may use the fast transforms.
  world.withoutStormPictures = true; atmosphere.model.fastTransforms = true;
  // What the run does not know about the atmosphere (ensemblePerturbation.js): how fast its
  // systems will really travel, and what the weather far upstream is really like.
  const own = `${state.seed}|${world.validHourUtc}|${member}`, regional = atmosphere.regional;
  // ...both scaled by how fast this flow spreads its errors (ensemblePerturbation.js FLOW), unless given; the same for every
  // run of an issue (worked out once for it).
  const centre = { x: regional.origin.x + regional.nx * regional.dx / 2, y: regional.origin.y + regional.ny * regional.dx / 2 };
  const flow = timingSpreadMs === undefined || upstreamShare === undefined ? flowFactorFor(`${state.seed}|${world.validHourUtc}`, atmosphere.model, centre) : 1;
  regional.timingErrorMs = timingErrorMs(own, timingSpreadMs ?? TIMING.spreadMs * flow);
  perturbUpstream(atmosphere.model, own, centre.x, upstreamShare ?? UPSTREAM.share * flow);
  // ...and the air over the map: the cap, the moisture coming back, the lift that starts storms.
  // (in pairs: runs 2k and 2k+1 have opposite errors).
  perturbMesoscale(atmosphere, `${state.seed}|${world.validHourUtc}|pair${Math.floor(member / 2)}`, mesoscale ?? mesoscaleShare(world.validHourUtc), undefined, member % 2 ? -1 : 1);
  // A day's record. With storms it also adds up the tornadoes the run's storms are expected to put down (expectedHazards.js),
  // starting with any already on the ground.
  const fresh = (ingredients, cheap = null) => ({
    ingredients: ingredients ? freshIngredients(n) : null,
    expected: ingredients ? null : (grids => { addOngoingTornadoes(world, grids); return grids; })(expectedTornadoGrids(n)),
    // (a storm day's highest significant hail and wind composites at each cell; cheap runs share their host's air and take none)
    environment: ingredients || cheap !== null ? null : { hail: new Float32Array(n), wind: new Float32Array(n) },
    // (and its highest violent tornado parameter at each cell, x10 in a byte, for the model page's ensemble VTP chances;
    // 2026-11-17. Display only: no outlook reads it.)
    vtp: ingredients || cheap !== null ? null : new Uint8Array(n),
    frames: [], seen: new Set(), initiations: [], startHour: world.validHourUtc, before: total(),
    // (supercell, line, other: the storm steps of each mode at each hour, for the discussion's storm mode; 2026-11-14)
    byHour: { storms: new Array(24).fill(0), severe: new Array(24).fill(0), tornado: new Array(24).fill(0), supercell: new Array(24).fill(0), line: new Array(24).fill(0), other: new Array(24).fill(0) }, steps: 0, stormy: new Uint8Array(n),
    result: { member, ...(cheap === null ? {} : { cheap }), flowSpread: flow, maxHailInches: 0, maxGustMph: 0, strongestTornadoMph: 0, environment: null, lines: [], ongoing: 0, stormTrack: [] }
  });
  const open = () => {
    // Past its storm days the run goes on without storms (see INGREDIENTS).
    if (days.length >= stormDays && atmosphere.stormsEnabled) { atmosphere.stormsEnabled = false; for (const storm of world.storms ?? []) storm.active = false; }
    return fresh(!atmosphere.stormsEnabled);
  };
  // The cheap runs' storm layers, each from a copy of the storms at the start, with its own chances.
  // Each has its own report log (2026-11-05: until then the host's, which every run's captures wrote to and read back,
  // so each run's hail and wind were the reports of all of them: with two cheap runs a host's 77 hail cells read 281).
  // (offstageStorms since 2026-11-22: until then every cheap run shared the host's, so a storm stepped past the map's edge
  // while its tornado ends - and the storms in the margin, InitiationEngine INFLOW - were stepped by every run in turn.)
  const LAYER = ['storms', 'offstageStorms', 'stormEngine', 'stormArchive', 'stormHistory', 'evolution', 'reportLog'];
  const layers = Array.from({ length: Math.max(0, cheapRuns | 0) }, (_, j) => ({
    j, days: [], day: null, open: true,
    state: { ...structuredClone({ storms: world.storms ?? [], offstageStorms: world.offstageStorms ?? [], stormEngine: world.stormEngine, reportLog: world.reportLog ?? null }), stormArchive: [], stormHistory: [], evolution: { ...world.evolution, config: { ...world.evolution.config, seed: `${state.seed}|outlook|${member}|cheap${j}` } } }
  }));
  // A day without storms: its chances from the ingredients summed within RISK_RADIUS_MILES.
  const fromIngredients = day => ({ ...day.result, ...ingredientDay(world, day.ingredients), fromHourUtc: day.startHour, toHourUtc: world.validHourUtc, storms: 0, tornadoes: 0, byHour: day.byHour });
  const close = day => {
    if (day.ingredients) return fromIngredients(day);
    const truth = aggregateTruth(day.frames, day.initiations, world.width, world.height, RISK_RADIUS_MILES / world.cellSizeMiles, world.cellSizeMiles);
    const chance = Object.fromEntries(CHANCE_FIELDS.map(field => [field, truth.chance[field]]));
    // Any severe weather (Day 3's one chance), and its tiers: a report of any of the three kinds.
    // The reports themselves (1 where there was one) go with the chances: the intensity groups are judged from them.
    const reports = Object.fromEntries(CHANCE_FIELDS.map(field => [field, truth[`${field}Exact`]]));
    const any = (name, ...fields) => { reports[name] = Uint8Array.from({ length: n }, (_, i) => (fields.some(field => reports[field][i]) ? 1 : 0)); chance[name] = practicallyPerfectChance(reports[name], world.width, world.height, world.cellSizeKm); };
    any('severe', 'tornado', 'wind', 'hail'); any('severeSig', 'tornadoSig', 'windSig', 'hailSig'); any('severeExtreme', 'tornadoExtreme', 'windExtreme', 'hailExtreme');
    return {
      ...day.result, width: world.width, height: world.height, cellMiles: world.cellSizeMiles, fromHourUtc: day.startHour, toHourUtc: world.validHourUtc,
      // The category the run's own day reached, judged as a day is verified.
      dayCategory: truth.worldRisk.reduce((best, c) => (rank(c) > rank(best) ? c : best), 'NONE'),
      ...(day.environment ? { environmentSignal: day.environment } : {}),
      ...(day.vtp ? { vtpMax: day.vtp } : {}),
      chance, reports, thunder: truth.storm, storms: day.seen.size,
      // The tornadoes the run's storms were expected to put down, per cell, and their sum (I2, 2026-11-05).
      expected: day.expected, expectedTornadoes: day.expected.tornado.reduce((a, v) => a + v, 0),
      // Every tornado on the ground in the period, those already down at its start too (2026-10-24: only
      // those that began in it were counted, and an outlook drew a 2% tornado area from a tornado still
      // down at 12Z while its text said none of the 8 runs had one).
      // (Rated EF0 or above only: countTornadoes.)
      tornadoes: countTornadoes(day.frames), byHour: day.byHour
    };
  };
  const days = [];
  let day = null, sent = 0;
  // (the days closed since the last part, each with its cheap runs' days)
  const send = () => { if (onProgress) for (; sent < days.length; sent++) onProgress({ index: sent, day: days[sent], cheap: layers.map(layer => layer.days[sent] ?? null) }); };
  for (let hour = 0; hour < hours - 1e-9; hour += OUTLOOK.stepHours) {
    send();
    // The hours before the outlook is out: the storms (the cheap runs' too) and the air go on, nothing is counted.
    if (hour + OUTLOOK.stepHours <= skipHours + 1e-9 && !days.length) {
      if (layers.some(layer => layer.open)) {
        const host = Object.fromEntries(LAYER.map(key => [key, world[key]])), target = world.validHourUtc + OUTLOOK.stepHours;
        for (const layer of layers) { if (!layer.open) continue; Object.assign(world, layer.state); atmosphere.stormTicksTo(target); for (const key of LAYER) layer.state[key] = world[key]; }
        Object.assign(world, host);
      }
      atmosphere.advanceLikeServer(OUTLOOK.stepHours);
      continue;
    }
    day ??= open();
    // The storms move as the live server moves them: in 5-minute ticks up to each atmosphere step, then the air takes
    // the step with the host's storms in it (AtmosphereWorld.advanceLikeServer; until 2026-11-05 advance(), which moved
    // them in one 30-minute jump and made about half the tornadoes and hail). The cheap runs' storms first, each swapped
    // in and ticked through the same air, so that only the host's storms act on it.
    if (!day.ingredients && layers.some(layer => layer.open)) {
      const host = Object.fromEntries(LAYER.map(key => [key, world[key]])), target = world.validHourUtc + OUTLOOK.stepHours;
      for (const layer of layers) {
        if (!layer.open) continue;
        Object.assign(world, layer.state);
        layer.day ??= fresh(false, layer.j);
        atmosphere.stormTicksTo(target, { onTick: hours => addExpectedTornadoes(world, layer.day.expected, hours) });
        for (const key of LAYER) layer.state[key] = world[key];
      }
      Object.assign(world, host);
    }
    atmosphere.advanceLikeServer(OUTLOOK.stepHours, { onTick: hours => addExpectedTornadoes(world, day.expected, hours) });
    if (day.environment) { const { hail, wind } = day.environment, vtp = day.vtp; world.forEachCell((cell, x, y) => { const k = y * world.width + x; hail[k] = Math.max(hail[k], significantHailParameter(cell)); wind[k] = Math.max(wind[k], derechoCompositeParameter(cell)); if (vtp) vtp[k] = Math.max(vtp[k], Math.min(255, Math.round(10 * (cell.derived?.vtp ?? 0)))); }); }
    if (day.ingredients) {
      const utcNow = Math.floor(((world.validHourUtc % 24) + 24) % 24);
      addIngredients(world, day.ingredients, OUTLOOK.stepHours);
      if (!day.result.environment && (utcNow === 22 || hour + OUTLOOK.stepHours >= hours - 1e-9 || hoursToDayEnd(world.validHourUtc) > 24 - 1e-6)) { day.result.environment = { ...describeEnvironment(world, null), hourUtc: utcNow }; day.result.lines = describeLines(atmosphere); }
      if (hour + OUTLOOK.stepHours >= hours - 1e-9 || hoursToDayEnd(world.validHourUtc) > 24 - 1e-6) { days.push(close(day)); day = null; }
      // (the cheap runs stop with the host's storms)
      for (const layer of layers) layer.open = false;
      continue;
    }
    const last = hour + OUTLOOK.stepHours >= hours - 1e-9, dayEnds = hoursToDayEnd(world.validHourUtc) > 24 - 1e-6;
    track(day, last, dayEnds);
    if (last || dayEnds) { days.push(close(day)); day = null; }
    // Each cheap run: its storms (moved above) swapped in, tracked, swapped out.
    if (layers.length) {
      const host = Object.fromEntries(LAYER.map(key => [key, world[key]]));
      for (const layer of layers) {
        if (!layer.open) continue;
        Object.assign(world, layer.state);
        track(layer.day, last, dayEnds);
        if (last || dayEnds) { layer.days.push(close(layer.day)); layer.day = null; }
        for (const key of LAYER) layer.state[key] = world[key];
      }
      Object.assign(world, host);
    }
  }
  send();
  if (onProgress) return { days: [], cheap: [], streamed: true };
  return { days, cheap: layers.map(layer => layer.days) };

  // One step's storms (those in the world now) into a day's record.
  function track(day, last, dayEnds) {
    const { result, byHour, seen } = day, known = seen.size, frame = captureTruth(world, day.frames, seen, day.initiations, places), utc = Math.floor(((world.validHourUtc % 24) + 24) % 24);
    byHour.storms[utc] += seen.size - known;
    // Each hour's counts (2026-10-20; until then whether there was any, which on a busy day put
    // every hour at the top and the outlook's window over the whole day): new storms, severe
    // storms and tornadoes on the ground at each step; and the storms going at the start.
    byHour.tornado[utc] += frame.tornadoes;
    // Where this run's storms are, for the model page's ensemble products (2026-10-29): [hour UTC, storm
    // number, x km, y km, reflectivity dBZ, updraft helicity, tornado] for each storm at each step. The tornado column is 0 with
    // none on the ground, else its rated wind so far in mph (TornadoEngine ratedWindMph; 1 until it has one; was 1 until 2026-11-17).
    const at = Math.round((world.stormEngine?.validHourUtc ?? world.validHourUtc) * 100) / 100;
    for (const storm of world.storms) if (storm.active && (storm.intensity ?? 0) >= 0.15) result.stormTrack.push([at, Number(String(storm.id).replace(/\D/g, '')) || 0, Math.round(storm.positionKm.x * 10) / 10, Math.round(storm.positionKm.y * 10) / 10, Math.round(storm.radar?.maxReflectivityDbz ?? 0), updraftHelicity(storm), storm.tornado?.onGround ? Math.max(1, Math.round(storm.tornado.ratedWindMph || storm.tornado.windSpeedMph || 1)) : 0]);
    for (let i = 0; i < n; i++) if (frame.storm[i]) day.stormy[i] = 1;
    // Storm mode (the engine's own, StormModeEngine describeStormMode): rotating storms on their own or in clusters, lines
    // (QLCS, MCS, segments; a line with supercells in it counts as a line), and the rest (multicells, pulse, elevated).
    for (const storm of world.storms) {
      if (!storm.active || (storm.intensity ?? 0) < 0.3) continue;
      const mode = String(storm.mode ?? '');
      byHour[/QLCS|MCS|line|segment/.test(mode) ? 'line' : /supercell/.test(mode) ? 'supercell' : 'other'][utc]++;
    }
    let severe = 0;
    for (const storm of world.storms) {
      if (!storm.active) continue;
      const hail = storm.currentHailSizeInches ?? 0, gust = storm.surfaceWind?.gustMph ?? 0;
      result.maxHailInches = Math.max(result.maxHailInches, hail); result.maxGustMph = Math.max(result.maxGustMph, gust);
      if (storm.tornado?.onGround) result.strongestTornadoMph = Math.max(result.strongestTornadoMph, storm.tornado.windSpeedMph ?? 0);
      for (const t of storm.tornadoHistory ?? []) if (t.startedHourUtc >= day.startHour) result.strongestTornadoMph = Math.max(result.strongestTornadoMph, t.peakWindSpeedMph ?? 0);
    }
    // When the severe weather comes: the places with hail, wind or a tornado reported in this step
    // (2026-10-23; until then the severe storms going at each step, which night storms that kept a
    // severe core for hours outweighed, so a day whose severe weather came at 6-9 pm read "most
    // likely between 06Z and 09Z").
    for (let i = 0; i < n; i++) if (frame.hail[i] || frame.wind[i] || frame.tornado[i]) severe++;
    byHour.severe[utc] += severe;
    if (day.steps++ === 0) result.ongoing = world.storms.filter(storm => storm.active && storm.intensity >= 0.3).length;
    // The air the storms will have: taken in the late afternoon, or at the last step of a short day.
    if (!result.environment && (utc === 22 || last || dayEnds)) { result.environment = { ...describeEnvironment(world, day.stormy), hourUtc: utc }; result.lines = describeLines(atmosphere); }
  }
}

// One member for one outlook day (hours must not run past the next 12Z).
export function runOutlookMember(state, member, hours) { return runOutlookMemberDays(state, member, hours)[0]; }

// The air the storms will have: in the late afternoon, in the moist air within reach (2 cells) of
// where this run's storms have been so far (2026-10-20; until then over all the moist air, whose
// median cap said "a strong cap will hold storms back" on days the storms broke it), or all the
// moist air before any storm has formed.
function describeEnvironment(world, stormy = null) {
  const cape = [], cin = [], shear = [], helicity = [], dewpoint = [], base = [];
  let u = 0, v = 0, n = 0, moist = 0, speedSum = 0, falls = 0, moistSpeedSum = 0;
  const speeds = [];
  const cinUnstable = [];
  const capeAll = [], shearAll = [], cinAll = [], changes = [];
  const { width, height } = world, near = new Uint8Array(width * height);
  let nearCount = 0;
  if (stormy) for (let i = 0; i < near.length; i++) if (stormy[i]) { const x = i % width, y = Math.floor(i / width); for (let yy = Math.max(0, y - 2); yy <= Math.min(height - 1, y + 2); yy++) for (let xx = Math.max(0, x - 2); xx <= Math.min(width - 1, x + 2); xx++) near[yy * width + xx] = 1; }
  world.forEachCell((cell, x, y) => { if (near[y * width + x] && cell.surface.dewpoint >= 58) nearCount++; });
  const useNear = nearCount >= 20;
  world.forEachCell((cell, x, y) => {
    const direction = (cell.levels[500].windDirection ?? 270) * Math.PI / 180, speed = cell.levels[500].windSpeed ?? 0;
    u += -Math.sin(direction) * speed; v += -Math.cos(direction) * speed; n++; speedSum += speed; speeds.push(speed); falls += Number(cell.levels[500].heightTendencyDm12h) || 0; changes.push(Number(cell.levels[500].heightTendencyDm12h) || 0);
    if (cell.surface.dewpoint < 58) return;
    moist++; moistSpeedSum += speed; if ((cell.derived.sounding?.mlcape ?? 0) >= 500) cinUnstable.push(Math.abs(cell.derived.sounding?.mlcin ?? 0)); capeAll.push(cell.derived.sounding?.mlcape ?? 0); shearAll.push(cell.derived.bulkShear ?? 0); cinAll.push(Math.abs(cell.derived.sounding?.mlcin ?? 0));
    if (useNear && !near[y * width + x]) return; dewpoint.push(cell.surface.dewpoint); cape.push(cell.derived.sounding?.mlcape ?? 0); cin.push(Math.abs(cell.derived.sounding?.mlcin ?? 0));
    shear.push(cell.derived.bulkShear ?? 0); helicity.push(cell.derived.srh ?? 0); base.push(cell.derived.lclAgl ?? 0);
  });
  return {
    // (Shear in the better part of that air, as the CAPE is: the median, until 2026-10-23, read
    // "weak (25-35 kt)" on days whose storms had 40-52 kt.)
    // (2026-10-24: the 90th percentile, as the CAPE is, since the 75th read "weak (25 kt)" beside maps
    // showing 45-53 kt; and the flow aloft as the mean speed, the vector mean having read 20-25 kt where
    // the map's middle had 27-31; and the change of the 500 mb heights over 12 hours, to name a trough.)
    // (2026-10-26: the cap is the whole moist sector's median too: near the runs' storms, where it had broken, it read "little
    // cap" beside a warm sector at MLCIN -70 to -87.)
    // (2026-10-26: the CAPE and shear quoted are the whole moist sector's 90th percentiles, as forecasters quote the warm
    // sector's upper values; near the runs' storms, which often sit in the weaker air, they read "MLCAPE to 2,000" and "to
    // 35 kt" beside analyses of 2,840 and 47-65. The heights' change is the strongest part of it, falls or rises, which a
    // trough brings; the map's mean called 17-21 dam of falls "about 9". docs/METEOROLOGIST-REVIEW-2026-10-25-evening.md.)
    // (2026-10-27: the cap is the weakest-capped quarter of that air, where storms can form, and the flow aloft the 75th percentile
    // of the region's 500 mb wind, the stronger flow a forecaster would cite: the median read "a strong cap" beside dryline
    // soundings at -50 to -59, and the moist air's mean wind "weak flow (15-25 kt)" beside 31-36 kt at mid-map.)
    // (Later on 2026-10-26: the cap is the median over the moist air with MLCAPE of 500 or more, where storms could form, and the
    // flow aloft is the mean over the moist air; with all the moist air, "a strong cap" read beside warm-sector CIN of -8 to -52,
    // and the map-wide mean wind "weak flow (25-30 kt)" beside moist-sector shear of 45-70 kt.)
    moistShare: moist / n, cape: quantile(capeAll, 0.9), capeMedian: quantile(cape, 0.5), cin: cinUnstable.length >= 10 ? quantile(cinUnstable, 0.25) : quantile(cinAll, 0.5), shear: quantile(shearAll, 0.9), helicity: quantile(helicity, 0.9),
    dewpoint: quantile(dewpoint, 0.5), cloudBaseM: quantile(base, 0.5), aloftKt: quantile(speeds, 0.75), aloftFromDeg: (Math.atan2(-u, -v) * 180 / Math.PI + 360) % 360,
    heightChangeDm: (() => { const fall = quantile(changes, 0.15), rise = quantile(changes, 0.85); return Math.abs(fall) >= Math.abs(rise) ? fall : rise; })(), heightChangeMeanDm: falls / n
  };
}

// The fronts, dryline and outflow boundaries on the map, each by where it lies (shares of the map).
function describeLines(atmosphere) {
  const world = atmosphere.world, wide = world.width * world.cellSizeKm, tall = world.height * world.cellSizeKm;
  return (atmosphere.boundaries ?? []).filter(line => line.type !== 'outflow' && (line.pointsKm?.length ?? 0) > 1).map(line => {
    const xs = line.pointsKm.map(p => p.x / wide), ys = line.pointsKm.map(p => p.y / tall);
    return { type: line.type, x: xs.reduce((a, b) => a + b, 0) / xs.length, y: ys.reduce((a, b) => a + b, 0) / ys.length, lengthKm: line.lengthKm ?? 0, northSouth: Math.max(...ys) - Math.min(...ys) > Math.max(...xs) - Math.min(...xs) };
  });
}

// The outlook for one day from its members' reports of that day.
// maxCategory: the highest category this issue may give (see OUTLOOK.leadCaps; the runtime adds
// the one-step limit from the last issue). regions: names the map's regions an area covers (the
// counties' place names), or null for compass parts.
export function combineOutlook(members, { caution = OUTLOOK.caution, issuedHourUtc, validFromHourUtc = issuedHourUtc, validToHourUtc, seed = null, day = 'day1', agreement: explicitAgreement = null, groupAgreement = OUTLOOK.groupAgreement, calibration = CALIBRATION, maxCategory = null, regions = null, previous = null, continuity = 0, cigCalibration = CIG_SHARE, cigEnvironment = CIG_ENVIRONMENT, ensemble = OUTLOOK.ensemble, categoryCutoffs = OUTLOOK.categoryCutoffs, gates = OUTLOOK.gates } = {}) {
  if (!members.length) throw new Error('an outlook needs at least one member');
  // The chance as the category reads it (OUTLOOK.categoryCutoffs): the highest contour level whose cutoff it reaches.
  const cutoffs = categoryCutoffs?.[day] ?? null;
  const forCategory = (hazard, percent) => {
    const table = cutoffs?.[hazard];
    if (!table) return percent;
    let level = 0;
    for (const value of PROBABILITY_LEVELS[hazard]) if (percent >= (table[value] ?? value) - 1e-9) level = value;
    return level;
  };
  const categoryAt = (hazard, percent, cig) => worldCategoryFromHazard(hazard, forCategory(hazard, percent), cig);
  let agreement = explicitAgreement ?? OUTLOOK.agreement;
  // Most runs made a High day of their own (OUTLOOK.highRunShare): the top levels and groups need no more of them.
  const highRuns = members.filter(m => m.dayCategory === 'HIGH').length / members.length, relaxed = gates.highRun !== false && highRuns >= OUTLOOK.highRunShare;
  if (relaxed) { agreement = [agreement[0], Math.min(agreement[1], highRuns)]; groupAgreement = [Math.min(groupAgreement[0], highRuns), Math.min(groupAgreement[1], highRuns)]; }
  // Each level's share of runs (see OUTLOOK.categoryAgreement), or the even steps of an agreement given.
  const byCategory = !explicitAgreement;
  const levelShare = (hazard, r, levels) => {
    if (!byCategory) return agreement[0] + (agreement[1] - agreement[0]) * r / Math.max(1, levels.length - 1);
    const share = OUTLOOK.categoryAgreement[worldCategoryFromHazard(hazard, levels[r], 1) ?? 'MRGN'] ?? agreement[1];
    return relaxed ? Math.min(share, highRuns) : share;
  };
  const { width, height, cellMiles } = members[0], n = width * height, count = members.length, hazards = OUTLOOK.hazards[day];
  const fields = Object.keys(members[0].chance), cellKm = cellMiles * 1.609344;
  // Each run's practically perfect chance of a field (percent): its tornadoes' from the tornadoes it was expected to
  // put down where it carries them and OUTLOOK.ensemble asks for it (I2), otherwise from what its storms did.
  const expectedOf = (m, field) => (ensemble?.expected && field === 'tornado' && !m.fromIngredients ? m.expected?.[field] ?? null : null);
  const ppCache = new Map(), runChance = (m, field) => {
    const expected = expectedOf(m, field);
    if (!expected) return m.chance[field];
    if (!ppCache.has(m)) ppCache.set(m, practicallyPerfectExpected(expected, width, height, cellKm));
    return ppCache.get(m);
  };
  // The members' average chance of each hazard and of each intensity tier (kept unrounded for
  // drawing smooth contours; never shown as a figure).
  const mean = Object.fromEntries(fields.map(field => [field, new Float32Array(n)])), thunder = new Float32Array(n);
  for (const m of members) { for (const field of fields) { const own = runChance(m, field); for (let i = 0; i < n; i++) mean[field][i] += own[i] / count; } for (let i = 0; i < n; i++) thunder[i] += (m.thunder[i] ? 1 : 0) / count; }
  // Fewer runs, wider chances.
  const sigma = spreadFor(day) / cellKm;
  if (sigma > 0) { for (const field of fields) mean[field] = spreadOut(mean[field], width, height, sigma); thunder.set(spreadOut(thunder, width, height, sigma)); }
  // Neighbourhood ensemble probabilities (OUTLOOK.ensemble.method 'nmep', I3): each hazard's chance is the share of the
  // runs with it within RISK_RADIUS_MILES (each run's own chance of that: 1 - exp(-its expected tornadoes there), or 1
  // where its reports came that near), smoothed once.
  const nmepSigmaKm = ensemble?.method === 'nmep' ? ensemble.sigmaKm?.[day] : null;
  if (Number.isFinite(nmepSigmaKm)) {
    const offsets = diskOffsets(RISK_RADIUS_MILES / cellMiles);
    for (const hazard of hazards) {
      const share = new Float32Array(n);
      for (const m of members) {
        const expected = expectedOf(m, hazard), reports = m.fromIngredients ? null : m.reports?.[hazard];
        let near;
        if (expected) near = chanceWithin(expected, width, height, offsets);
        else if (reports) { near = new Float32Array(n); for (let i = 0; i < n; i++) if (reports[i]) { const x = i % width, y = (i - x) / width; for (const [dx, dy] of offsets) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < width && Y < height) near[Y * width + X] = 1; } } }
        else near = m.chance[hazard].map(v => v / 100);
        for (let i = 0; i < n; i++) share[i] += near[i] / count;
      }
      const smooth = spreadOut(share, width, height, nmepSigmaKm / cellKm);
      mean[hazard] = smooth.map(v => 100 * v);
    }
  }
  // Continuity with the last issue for this day (its blended chances, previous.blend): each field
  // both have keeps that share of the last one.
  if (previous?.blend && continuity > 0 && previous.width === width && previous.height === height) {
    for (const field of fields) { const was = previous.blend.mean[field]; if (was) for (let i = 0; i < n; i++) mean[field][i] = (1 - continuity) * mean[field][i] + continuity * was[i]; }
    if (previous.blend.thunder) for (let i = 0; i < n; i++) thunder[i] = (1 - continuity) * thunder[i] + continuity * previous.blend.thunder[i];
  }
  const blend = { mean: Object.fromEntries(fields.map(field => [field, Float32Array.from(mean[field])])), thunder: Float32Array.from(thunder) };
  // The runs' own chance, kept for calibrating (outlook-verify --calibration-data), and the
  // chance issued: calibrated to the chance that verified (outlookCalibration.js).
  const rawChance = Object.fromEntries(hazards.map(hazard => [hazard, Float32Array.from(mean[hazard])]));
  // A Day 1 issued after the day is under way (updateAfterHours into it) has its own table where there is
  // one: its runs start with storms going and cover less of the day, and the 12Z table left the 18Z
  // update a category too high on 23% of days (2026-10-23, scripts/outlook-updates-verify.mjs).
  // Hours into the outlook's own day (12Z to 12Z): an issue made before the day starts (the server's 06Z) is
  // negative and takes the morning table, as outlook-updates-verify.mjs scores and fits it. (Until 2026-11-16 the
  // hour was taken modulo 24, so the 06Z issue counted as 18 h into its day and was read through day1update.)
  const into = Number.isFinite(validToHourUtc) ? (issuedHourUtc ?? 0) - (validToHourUtc - 24) : ((((issuedHourUtc ?? 0) - OUTLOOK.dayStartUtc) % 24) + 24) % 24;
  const table = day === 'day1' && into >= OUTLOOK.updateAfterHours && calibration.day1update ? 'day1update' : day;
  const lean = caution?.[day] ?? 1;
  const chance = Object.fromEntries(hazards.map(hazard => [hazard, rawChance[hazard].map(raw => lean * calibrateChance(table, hazard, raw, calibration, { guard: gates.guard !== false }))]));
  // A higher level only where enough runs agree (OUTLOOK.agreement): the share of runs with the
  // hazard nearby, spread out as the chances are.
  const agreed = Object.fromEntries(hazards.map(hazard => {
    const levels = PROBABILITY_LEVELS[hazard], [least, most] = agreement;
    let support = new Float32Array(n);
    for (const m of members) { const own = runChance(m, hazard); for (let i = 0; i < n; i++) if (own[i] >= levels[0] - 1e-9) support[i] += 1 / count; }
    if (sigma > 0) support = spreadOut(support, width, height, sigma);
    let held = 0;
    if (gates.agreement === false) return [hazard, 0];
    for (let i = 0; i < n; i++) {
      let allowed = -1;
      for (let r = 0; r < levels.length; r++) if (support[i] >= levelShare(hazard, r, levels) - 1e-6) allowed = r;
      const ceiling = allowed + 1 < levels.length ? levels[allowed + 1] - 0.01 : Infinity;
      if (chance[hazard][i] > ceiling) { chance[hazard][i] = ceiling; held++; }
    }
    return [hazard, held / n];
  }));
  // The intensity group wanted at each point (each area inside a contour judged as a whole: the
  // highest tier that a large enough share of its severe weather is expected to reach), before
  // it is held to what the contour level allows.
  // How much of each kind the runs had at each cell: the share of them with a report there
  // (members made without their reports are read from their chances).
  const amount = Object.fromEntries(fields.map(field => [field, new Float32Array(n)])), zero = new Float32Array(n);
  for (const m of members) for (const field of fields) { const from = (m.fromIngredients ? null : m.reports?.[field]) ?? m.chance[field]; for (let i = 0; i < n; i++) amount[field][i] += from[i] / count; }
  // Each run's own reports, for judging the groups by the typical run (contourCigAreas).
  const own = (m, field) => (m.fromIngredients ? null : m.reports?.[field]) ?? m.chance[field] ?? zero;
  // The environment's signal for each hazard's significant tier: the mean of the runs that carry one (the full runs).
  const environmentFor = hazard => {
    const carrying = members.filter(m => m.environmentSignal?.[hazard]);
    if (!carrying.length) return null;
    const grid = new Float32Array(n); for (const m of carrying) { const e = m.environmentSignal[hazard]; for (let i = 0; i < n; i++) grid[i] += e[i] / carrying.length; }
    return grid;
  };
  const judged = Object.fromEntries(hazards.map(hazard => [hazard, contourCigAreas(hazard, chance[hazard], amount[hazard], CIG_TIERS[hazard].map(field => amount[field] ?? zero), width, height, (members.every(m => m.fromIngredients) ? OUTLOOK.ingredientCigBounds[day]?.[hazard] : undefined), members.map(m => ({ amount: own(m, hazard), significant: CIG_TIERS[hazard].map(field => own(m, field)) })), cigCalibration?.[day]?.[hazard] ?? null, environmentFor(hazard), cigEnvironment?.[day]?.[hazard] ?? null)]));
  const intensity = Object.fromEntries(hazards.map(hazard => [hazard, judged[hazard].cig])), cigAreas = Object.fromEntries(hazards.map(hazard => [hazard, judged[hazard].areas]));
  // The intensity groups raise the category too, so they also need the runs to agree: a group
  // only where enough runs had its tier near (their own chance of it at least the hazard's
  // lowest level), from the first group's share to the highest's (OUTLOOK.groupAgreement).
  // (Without it, with the runs' errors over the map, one or two strong runs drew a group on twice
  // as many days as had one; with a third of the runs for the first group, still 1.75 times.)
  // (Not where the groups are calibrated (CIG_SHARE): the calibrated share is the agreement asked for.)
  for (const hazard of hazards) {
    if (cigCalibration?.[day]?.[hazard]) continue;
    const tiers = CIG_TIERS[hazard], [least, most] = groupAgreement, lowest = PROBABILITY_LEVELS[hazard][0];
    tiers.forEach((field, t) => {
      if (!members[0].chance[field]) return;
      const need = least + (most - least) * t / Math.max(1, tiers.length - 1);
      let support = new Float32Array(n);
      for (const m of members) for (let i = 0; i < n; i++) if (m.chance[field][i] >= lowest - 1e-9) support[i] += 1 / count;
      if (sigma > 0) support = spreadOut(support, width, height, sigma);
      for (let i = 0; i < n; i++) if (support[i] < need - 1e-6 && intensity[hazard][i] > t) intensity[hazard][i] = t;
    });
  }
  // The day's highest category anchored to the full runs' own (OUTLOOK.anchor).
  const anchor = process.env.OUTLOOK_ANCHOR === '0' ? null : OUTLOOK.anchor?.[day];   // (OUTLOOK_ANCHOR=0: scored without, outlook-verify)
  const full = members.filter(m => !m.fromIngredients && m.dayCategory);
  if (anchor && full.length >= 3) {
    const ranks = full.map(m => rank(m.dayCategory)).sort((a, b) => a - b), target = ranks[Math.min(ranks.length - 1, Math.floor(anchor.share * ranks.length))];
    // The category a hazard reaches over at least anchor.minShare of the map (its top over any place, for the test of top).
    const topWith = (hazard, factor, peak, least = 1) => { const counts = new Array(WORLD_RISK_ORDER.length).fill(0); for (let i = 0; i < n; i++) { const c = chance[hazard][i]; if (!(c > 0)) continue; const lifted = c * (1 + (factor - 1) * (c / peak) ** (anchor.power ?? 2)); counts[rank(categoryAt(hazard, lifted, intensity[hazard][i]))]++; } let covered = 0; for (let r = counts.length - 1; r > 0; r--) { covered += counts[r]; if (covered >= least) return r; } return 0; };
    const least = Math.max(1, Math.round((anchor.minShare ?? 0) * n));
    let top = 0; for (const hazard of hazards) top = Math.max(top, topWith(hazard, 1, 1));
    if (top < target) {
      let pick = null;
      for (const hazard of hazards) {
        let peak = 0; for (let i = 0; i < n; i++) peak = Math.max(peak, chance[hazard][i]);
        if (!(peak > 0)) continue;
        for (let factor = 1.02; factor <= anchor.liftMax + 1e-9; factor += 0.02) if (topWith(hazard, factor, peak, least) >= target) { if (!pick || factor < pick.factor) pick = { hazard, factor, peak }; break; }
      }
      if (pick) for (let i = 0; i < n; i++) { const c = chance[pick.hazard][i]; if (c > 0) chance[pick.hazard][i] = Math.min(100, c * (1 + (pick.factor - 1) * (c / pick.peak) ** 2)); }
    } else if (top > target) maxCategory = maxCategory && rank(maxCategory) < target ? maxCategory : WORLD_RISK_ORDER[target];
  }
  // The cap: where a hazard alone would give more than maxCategory, its intensity group and its chance come down to the
  // combination that gives the highest category within the cap, with the fewest contour levels taken off the chance and
  // then the highest group. (Until 2026-11-28 the group came off first, then the chance: 60% with CIG1 (High) under a
  // Moderate cap lost its group and fell to Enhanced, two steps, under hatching that still showed CIG1; now 45% CIG1.)
  let capped = 0;
  if (maxCategory) for (const hazard of hazards) {
    const levels = PROBABILITY_LEVELS[hazard], cap = rank(maxCategory);
    for (let i = 0; i < n; i++) {
      if (rank(categoryAt(hazard, chance[hazard][i], intensity[hazard][i])) <= cap) continue;
      const at = levels.filter(l => chance[hazard][i] >= l - 1e-9);
      let best = null;
      for (let drop = 0; drop <= at.length; drop++) {
        const percent = drop === 0 ? chance[hazard][i] : (at[at.length - 1 - drop] ?? 0);
        for (let g = intensity[hazard][i]; g >= 0; g--) {
          const r = rank(categoryAt(hazard, percent, g));
          if (r <= cap && (!best || r > best.r)) best = { r, percent, g };
        }
      }
      chance[hazard][i] = best.percent; intensity[hazard][i] = best.g;
      capped++;
    }
  }
  // The contour levels tidied (OUTLOOK.tidy): a speck of a level goes down to the level around it, a pinhole comes up to it.
  const minCells = Math.max(1, Math.round((OUTLOOK.tidy?.minSqMi ?? 0) / (cellMiles * cellMiles)));
  if (OUTLOOK.tidy) for (const hazard of hazards) {
    const levels = PROBABILITY_LEVELS[hazard], reached = Uint8Array.from(chance[hazard], v => levels.filter(l => v >= l - 1e-9).length), tidied = tidyRanks(Uint8Array.from(reached), width, height, { top: levels.length, minCells });
    for (let i = 0; i < n; i++) if (tidied[i] < reached[i]) chance[hazard][i] = Math.min(chance[hazard][i], levels[tidied[i]] - 0.01); else if (tidied[i] > reached[i]) chance[hazard][i] = levels[tidied[i] - 1];
  }
  const level = Object.fromEntries(hazards.map(hazard => [hazard, new Uint8Array(n)])), cig = Object.fromEntries(hazards.map(hazard => [hazard, new Uint8Array(n)])), category = new Array(n);
  for (let i = 0; i < n; i++) {
    const here = {};
    for (const hazard of hazards) {
      const wanted = intensity[hazard][i];
      level[hazard][i] = probabilityLevel(hazard, chance[hazard][i]);
      cig[hazard][i] = drawnCig(hazard, chance[hazard][i], wanted);
      here[hazard] = { percent: forCategory(hazard, chance[hazard][i]), cig: wanted };
    }
    category[i] = worldCategory(here, { thunder: thunder[i] >= OUTLOOK.thunderShare });
  }
  // The categories tidied (OUTLOOK.tidy): no specks or pinholes, and each ringed by the one below.
  if (OUTLOOK.tidy) { const ranks = tidyRanks(Uint8Array.from(category, rank), width, height, { top: WORLD_RISK_ORDER.length - 1, minCells, gapCells: OUTLOOK.tidy.gapCells ?? 0, ringFrom: rank('MRGN') }); for (let i = 0; i < n; i++) category[i] = WORLD_RISK_ORDER[ranks[i]]; }
  const highest = category.reduce((best, c) => (rank(c) > rank(best) ? c : best), 'NONE');
  const areas = Object.fromEntries(WORLD_RISK_ORDER.map(c => [c, category.filter(v => rank(v) >= rank(c)).length / n]));
  const sum = key => members.map(m => m[key]);
  const hours = which => { const total = new Array(24).fill(0); for (const m of members) (m.byHour?.[which] ?? []).forEach((v, h) => { total[h] += v; }); return total; };
  // The highest contour level and intensity group of each hazard, and where the chance is greatest.
  const top = Object.fromEntries(hazards.map(hazard => {
    let best = 0; for (let i = 1; i < n; i++) if (chance[hazard][i] > chance[hazard][best]) best = i;
    return [hazard, { level: Math.max(...level[hazard]), cig: Math.max(...cig[hazard]), x: (best % width + 0.5) / width, y: (Math.floor(best / width) + 0.5) / height }];
  }));
  const outlook = {
    day, hazards, issuedHourUtc, validFromHourUtc, validToHourUtc, seed, members: count, highRuns, width, height, cellMiles, agreementHeld: agreed, rawChance, blend, capped: capped > 0, maxCategory,
    chance, intensity, cigAreas, level, cig, thunder, category, highest, areas, top,
    expected: {
      // The range of the runs: with only a few of them, the least and the most.
      tornadoes: { low: count < 5 ? Math.min(...sum('tornadoes')) : quantile(sum('tornadoes'), 0.1), middle: quantile(sum('tornadoes'), 0.5), high: count < 5 ? Math.max(...sum('tornadoes')) : quantile(sum('tornadoes'), 0.9) },
      storms: quantile(sum('storms'), 0.5), hailInches: quantile(sum('maxHailInches'), 0.5), gustMph: quantile(sum('maxGustMph'), 0.5), tornadoMph: quantile(sum('strongestTornadoMph'), 0.5),
      membersWithTornado: members.filter(m => m.tornadoes > 0).length,
      // How much ground each run had severe weather on (cells), for the uncertainty.
      severeCells: (() => { const cells = members.map(m => (m.reports?.severe ?? m.chance.severe ?? []).reduce((a, v) => a + (v > 0 ? 1 : 0), 0)); return { low: Math.min(...cells), middle: quantile(cells, 0.5), high: Math.max(...cells) }; })()
    },
    ongoing: members.reduce((a, m) => a + (m.ongoing ?? 0), 0) / count,
    timing: { storms: hours('storms'), severe: hours('severe'), tornado: hours('tornado'), supercell: hours('supercell'), line: hours('line'), other: hours('other') },
    // Made from the ingredients for storms alone (Day 3), not from storms the runs ran.
    fromIngredients: members.every(m => m.fromIngredients),
    environment: averageEnvironment(members.map(m => m.environment).filter(Boolean)), lines: members[0].lines ?? []
  };
  // The hazard behind the highest category.
  outlook.leading = rank(highest) < rank('MRGN') ? null : hazards.find(hazard => category.some((c, i) => c === highest && categoryAt(hazard, chance[hazard][i], intensity[hazard][i]) === highest)) ?? null;
  // The names of the areas each category covers (the map's own regions where it has them).
  const nameOf = inside => (regions && inside.some(Boolean) ? regions(inside) : null) ?? describeArea(inside, width, height);
  outlook.areaNames = Object.fromEntries(['MRGN', 'SLGT', 'ENH', 'MDT', 'HIGH'].map(c => [c, nameOf(category.map(v => rank(v) >= rank(c)))]));
  // Where each hazard is greatest, by the same names as the categories (its highest contour level's area; 2026-11-14,
  // until then a ninth of the map by compass, "the south-central part of the region", beside headlines in the map's regions).
  outlook.hazardAreaNames = Object.fromEntries(hazards.filter(hazard => top[hazard].level > 0).map(hazard => [hazard, nameOf(Array.from(level[hazard], v => v >= top[hazard].level))]));
  outlook.discussion = writeDiscussion(outlook);
  return outlook;
}

function averageEnvironment(list) {
  if (!list.length) return null;
  const out = {}; for (const key of Object.keys(list[0])) out[key] = list.reduce((a, e) => a + e[key], 0) / list.length;
  return out;
}

// --- The discussion: the outlook in words. As in the real ones, it speaks of areas, hazards,
// timing and reasoning; chances appear only as the contour levels on the maps. ---
const COMPASS = ['north', 'north-northeast', 'northeast', 'east-northeast', 'east', 'east-southeast', 'southeast', 'south-southeast', 'south', 'south-southwest', 'southwest', 'west-southwest', 'west', 'west-northwest', 'northwest', 'north-northwest'];
const compass = degrees => COMPASS[Math.round(((degrees % 360) + 360) % 360 / 22.5) % 16];
const PARTS = [['northwestern', 'north-central', 'northeastern'], ['western', 'central', 'eastern'], ['southwestern', 'south-central', 'southeastern']];
const partAt = (x, y) => PARTS[Math.min(2, Math.floor(y * 3))][Math.min(2, Math.floor(x * 3))];
const list = words => (words.length <= 1 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);
const clock = hourUtc => `${String(((Math.round(hourUtc) % 24) + 24) % 24).padStart(2, '0')}Z`;
// Local time is the Plains' daylight time in the season of storms, CDT (UTC-5; until 2026-10-20 UTC-6).
const localTime = hourUtc => { const h = (((Math.round(hourUtc) - 5) % 24) + 24) % 24; return `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'} CDT`; };
const sentence = text => text[0].toUpperCase() + text.slice(1);

// The parts of the map an area covers (a part counts when at least a third of it is inside).
export function describeArea(inside, width, height) {
  const share = PARTS.map(row => row.map(() => ({ in: 0, all: 0 })));
  for (let i = 0; i < inside.length; i++) { const cell = share[Math.min(2, Math.floor(Math.floor(i / width) * 3 / height))][Math.min(2, Math.floor((i % width) * 3 / width))]; cell.all++; if (inside[i]) cell.in++; }
  const total = inside.reduce((a, v) => a + (v ? 1 : 0), 0);
  if (!total) return null;
  if (total >= 0.8 * inside.length) return 'most of the region';
  const named = []; PARTS.forEach((row, y) => row.forEach((name, x) => { if (share[y][x].in >= share[y][x].all / 3) named.push(name); }));
  if (!named.length) { let cx = 0, cy = 0; for (let i = 0; i < inside.length; i++) if (inside[i]) { cx += (i % width + 0.5) / width; cy += (Math.floor(i / width) + 0.5) / height; } return `a small part of the ${partAt(cx / total, cy / total)} region`; }
  if (named.length >= 7) return 'much of the region';
  return `${list(named)} parts of the region`;
}

// The hours holding the middle share of a count by hour, from the start of the period: the first
// hour by which lowShare of it has happened and the hour by which highShare has, and the busiest
// hour; null when there is none. (2026-10-20, in place of the run of hours at least a third as busy
// as the busiest, which on a busy day reached across the whole day.)
function spanOf(byHour, startUtc, lowShare = 0.15, highShare = 0.85) {
  return lowShare === 0.15 && highShare === 0.85 ? densestSpan(byHour, startUtc) : spanThrough(byHour, startUtc, lowShare, highShare);
}
// The shortest run of hours in the period holding share of a count by hour (the earliest such run
// when several tie), with its busiest hour; null when there is none. (2026-10-20, for the hours
// severe weather and tornadoes are most likely: the middle 70% from the period's start spanned
// 16-19 hours on days with storms both in the afternoon and at night, "between 16Z and 11Z".)
function densestSpan(byHour, startUtc, share = 0.6) {
  const order = Array.from({ length: 24 }, (_, k) => (startUtc + k) % 24), total = byHour.reduce((a, b) => a + b, 0);
  if (!total) return null;
  let best = null;
  for (let a = 0; a < 24; a++) { let sum = 0; for (let b = a; b < 24; b++) { sum += byHour[order[b]]; if (sum >= share * total - 1e-9) { if (!best || b - a < best.b - best.a) best = { a, b }; break; } } }
  let peak = order[best.a]; for (let k = best.a; k <= best.b; k++) if (byHour[order[k]] > byHour[peak]) peak = order[k];
  return { first: order[best.a], last: order[best.b], peak };
}
function spanThrough(byHour, startUtc, lowShare, highShare) {
  const order = Array.from({ length: 24 }, (_, k) => (startUtc + k) % 24), total = byHour.reduce((a, b) => a + b, 0);
  if (!total) return null;
  let sum = 0, first = null, last = null, peak = order[0];
  for (const h of order) { sum += byHour[h]; if (first === null && sum > lowShare * total) first = h; if (last === null && sum >= highShare * total - 1e-9) last = h; if (byHour[h] > byHour[peak]) peak = h; }
  return { first, last, peak };
}


// How a hazard's maps read, in words: its highest contour gives how much of it, its highest
// intensity group how strong. Each entry is [lowest contour level, words, verb].
const AMOUNT = {
  // (The lowest of each is "possible", as the SPC words a 2% tornado or 5% hail or wind area;
// "expected" until 2026-10-21.)
  tornado: [[30, 'numerous tornadoes', 'are'], [15, 'several tornadoes', 'are'], [5, 'a few tornadoes', 'are'], [2, 'a tornado or two', 'is', 'possible']],
  wind: [[60, 'widespread damaging winds', 'are'], [30, 'scattered damaging winds', 'are'], [5, 'isolated damaging winds', 'are', 'possible']],
  hail: [[45, 'widespread large hail', 'is'], [15, 'scattered large hail', 'is'], [5, 'isolated large hail', 'is', 'possible']],
  severe: [[45, 'widespread severe thunderstorms', 'are'], [15, 'scattered severe thunderstorms', 'are'], [5, 'isolated severe thunderstorms', 'are', 'possible']]
};
const STRENGTH = {
  tornado: ['', ', some of them strong (EF2 or stronger)', ', some of them intense (EF3 or stronger)', ', with violent tornadoes (EF4 or stronger) possible'],
  wind: ['', ', some of them significant (75 mph or more)', ', some of 85 mph or more', ', with gusts near 100 mph possible'],
  hail: ['', ', some of it very large (2 inches or more)', ', some of it giant (3.5 inches or more)'],
  severe: ['', ', some of it significant (strong tornadoes, 75 mph gusts or 2 inch hail)', ', some of it intense (EF3 or stronger tornadoes, 85 mph gusts or 3.5 inch hail)']
};
const DAY_NUMBER = { day1: 1, day2: 2, day3: 3 }, WHEN = { day1: 'today', day2: 'tomorrow', day3: 'on Day 3' };
function threat(hazard, top) {
  const found = AMOUNT[hazard].find(([level]) => top.level >= level);
  return found ? { words: `${found[1]}${STRENGTH[hazard][top.cig] ?? ''}`, verb: `${found[2]} ${found[3] ?? 'expected'}` } : null;
}

// The part of the day an hour (UTC) falls in, in the region's clock time.
const localHour = hourUtc => (((Math.round(hourUtc) - 5) % 24) + 24) % 24;
const partOfDay = hourUtc => { const h = localHour(hourUtc); return h >= 6 && h < 12 ? 'during the morning' : h < 17 && h >= 12 ? 'during the afternoon' : h >= 17 && h < 22 ? 'during the evening' : 'overnight'; };
// What the period is called (2026-11-14: a Day 1 issued at 01Z, 8 pm, spoke of "today"): a Day 1 that starts in the evening or
// at night is "tonight", one that starts in the afternoon "this afternoon and tonight".
function whenOf(o) {
  if (o.day !== 'day1') return WHEN[o.day] ?? 'today';
  const h = localHour(o.validFromHourUtc ?? o.issuedHourUtc ?? OUTLOOK.dayStartUtc);
  return h >= 18 || h < 5 ? 'tonight' : h >= 14 ? 'this afternoon and tonight' : 'today';
}
// When the runs' air was read (describeEnvironment, at 22Z or the period's last step), in words that open the synopsis
// (2026-11-14: "By late afternoon" three times over in a Day 1 that ran from 8 pm to 7 am).
function airTime(hourUtc) {
  const h = localHour(Number.isFinite(hourUtc) ? hourUtc : 22);
  return h >= 15 && h < 20 ? 'By late afternoon' : h >= 20 ? 'This evening' : h < 5 ? 'Overnight' : h < 11 ? 'By early morning' : 'By early afternoon';
}
// The runs' storm mode in words (2026-11-14): from the storm steps of each mode by hour (combineOutlook timing).
function stormModeSentence(o, from) {
  const t = o.timing ?? {}, sum = list => (list ?? []).reduce((a, v) => a + v, 0);
  const sc = sum(t.supercell), line = sum(t.line), other = sum(t.other), total = sc + line + other;
  if (!(total > 0)) return '';
  // The middle of each mode's hours, counted from the period's start.
  const middle = list => { let a = 0, w = 0; (list ?? []).forEach((v, h) => { a += v * ((h - from + 24) % 24); w += v; }); return w ? a / w : 0; };
  const scShare = sc / total, lineShare = line / total, otherShare = other / total;
  if (scShare >= 0.3 && lineShare >= 0.3) {
    const later = middle(t.line) - middle(t.supercell);
    return later >= 2 ? `Supercells are expected first, growing upscale into lines and clusters ${partOfDay((from + Math.round(middle(t.line))) % 24)}.` : 'A mix of supercells and lines is expected.';
  }
  if (scShare >= 0.5) return otherShare >= 0.3 ? 'Storms are expected to be a mix of supercells and multicell clusters.' : 'Storms are expected to be mainly supercells.';
  if (lineShare >= 0.5) return 'Storms are expected to organize mainly into lines and clusters.';
  return scShare >= 0.2 ? 'Storms are expected to be mostly multicell clusters, with a few supercells.' : 'Storms are expected to be mostly multicell clusters and short-lived cells.';
}

export function writeDiscussion(o) {
  const { width, height } = o, at = c => o.category.map(v => rank(v) >= rank(c)), label = c => WORLD_RISK_LABELS[c].toUpperCase();
  const lines = [], start = OUTLOOK.dayStartUtc, when = whenOf(o), hazards = o.hazards ?? WORLD_HAZARDS;
  // Headline: the categories from the highest down, each with where it is.
  const headline = [];
  const named = c => o.areaNames?.[c] ?? describeArea(at(c), width, height);
  // A lower category is named only where its area reads differently from those above it (2026-10-21:
  // "much of the Big Blue Valley into much of the Smoky Hills" three times over).
  const said = new Set();
  for (const c of ['HIGH', 'MDT', 'ENH', 'SLGT']) { if (rank(o.highest) >= rank(c) && o.areas[c] > 0 && !said.has(named(c))) { said.add(named(c)); headline.push(`...THERE IS ${c === 'ENH' ? 'AN' : 'A'} ${label(c)} OF SEVERE THUNDERSTORMS OVER ${named(c).toUpperCase()}...`); } }
  if (!headline.length) headline.push(rank(o.highest) >= rank('MRGN') ? `...THERE IS A MARGINAL RISK OF SEVERE THUNDERSTORMS OVER ${named('MRGN').toUpperCase()}...` : o.areas.TSTM > 0 ? '...NO SEVERE THUNDERSTORM AREAS FORECAST...' : '...NO THUNDERSTORM AREAS FORECAST...');
  lines.push(`Day ${DAY_NUMBER[o.day] ?? 1} Convective Outlook`, `Issued ${clock(o.issuedHourUtc)}. Valid ${clock(o.validFromHourUtc ?? o.issuedHourUtc)} to ${clock(o.validToHourUtc)}`, '', ...headline, '');

  const severe = rank(o.highest) >= rank('MRGN'), threats = hazards.map(hazard => threat(hazard, o.top[hazard])).filter(Boolean);
  const severeArea = (o.areas.SLGT > 0 ? named('SLGT') : null) ?? named('MRGN');
  lines.push('...SUMMARY...');
  const marginal = o.highest === 'MRGN';
  // (Day 3 gives one chance, of any severe weather: its amount is the sentence itself, not a list of "main hazards" that
  // repeats it, 2026-11-14: "The main hazards: scattered severe thunderstorms".)
  const onlySevere = hazards.length === 1 && hazards[0] === 'severe', allSevere = onlySevere ? threats[0] : null;
  if (severe && allSevere) lines.push(`${sentence(allSevere.words.split(',')[0])} ${allSevere.verb} ${when} over ${severeArea}.${rank(o.highest) >= rank('ENH') ? ` The greatest risk is over ${named(o.highest)}.` : ''}`);
  else if (severe) lines.push(`${marginal ? 'Isolated severe thunderstorms are possible' : 'Severe thunderstorms are expected'} ${when} over ${severeArea}. ${threats.length ? `The main hazards: ${threats.map(t => t.words).join('; ')}.` : 'Isolated severe weather is possible.'}${rank(o.highest) >= rank('ENH') ? ` The greatest risk is over ${named(o.highest)}.` : ''}`);
  else lines.push(o.areas.TSTM > 0 ? `Thunderstorms are expected over part of the region ${when}, but severe weather is not.` : `No thunderstorms are expected ${when}.`);
  lines.push('');

  // Synopsis: the air and the features the storms will work with.
  const e = o.environment;
  if (e) {
    lines.push('...SYNOPSIS...');
    // (Judged on the number the text gives: 'a weak flow (35 kt)' until 2026-10-24.)
    const aloftKt = Math.round(e.aloftKt / 5) * 5, flow = aloftKt >= 55 ? 'A strong' : aloftKt >= 35 ? 'A moderate' : 'A weak';
    // (The share is of dewpoints of 58 F or more in the late afternoon, said as such.)
    // (The time the runs' air was read opens the synopsis once; 2026-11-14, see airTime.)
    const moisture = e.moistShare >= 0.75 ? 'Dewpoints of 58 F or more cover most of the region' : e.moistShare >= 0.4 ? 'Dewpoints of 58 F or more cover about half of the region' : e.moistShare > 0.05 ? 'Dewpoints of 58 F or more are confined to a small part of the region' : 'The air over the region is dry';
    const tens = Math.floor(e.dewpoint / 10) * 10, dewpoints = `${e.dewpoint - tens < 3.5 ? 'lower ' : e.dewpoint - tens >= 6.5 ? 'upper ' : 'mid '}${tens}s F`;
    const change = Number(e.heightChangeDm) || 0, aloft = change <= -10 ? ` Heights aloft are falling sharply (up to about ${Math.round(-change)} dam in 12 hours) as an upper trough approaches.` : change <= -4 ? ` Heights aloft are falling (up to about ${Math.round(-change)} dam in 12 hours) ahead of an upper trough.` : change <= -2 ? ' Heights aloft are falling slowly ahead of an upper trough.' : change >= 6 ? ` Heights aloft are rising (about ${Math.round(change)} dam in 12 hours) under a building ridge.` : change >= 2 ? ' Heights aloft are rising slowly.' : '';
    lines.push(`${airTime(e.hourUtc)}, ${flow.toLowerCase()} ${compass(e.aloftFromDeg)}erly flow aloft (${aloftKt} kt at 500 mb) crosses the region.${aloft} ${moisture}${e.moistShare > 0.05 ? `, with dewpoints mostly in the ${dewpoints}` : ''}.`);
    const drawn = [];
    // (A dryline is named by the westernmost drawn, the moist air's western edge; the longest had named a line on the eastern side
    // of a moist tongue, 2026-10-26. Fronts by the longest.)
    for (const type of ['dryline', 'cold', 'warm', 'stationary']) { const found = o.lines.filter(l => l.type === type).sort((a, b) => type === 'dryline' ? a.x - b.x : b.lengthKm - a.lengthKm)[0]; if (found) drawn.push(`${type === 'dryline' ? 'a dryline' : `a ${type} front`} over the ${partAt(found.x, found.y)} part of the region`); }
    if (drawn.length) lines.push(`The surface analysis is then expected to show ${list(drawn)}.`);
    if (e.moistShare > 0.05 && e.cape >= 250) {
      // ("Extreme" from 4,000 J/kg, as forecasters use it; 3,500 until 2026-10-20.)
      const instability = e.cape >= 4000 ? 'extreme' : e.cape >= 2500 ? 'strong' : e.cape >= 1000 ? 'moderate' : 'weak';
      // (Judged on the number the text gives, so it never reads 'weak (to 35 kt)'.)
      const shearKt = Math.round(e.shear / 5) * 5, shear = shearKt >= 50 ? 'strong' : shearKt >= 35 ? 'sufficient' : 'weak';
      // (The cap where the runs' storms are: strong there means they form only where lift breaks it.)
      // Why no severe weather where nothing caps it: from the fields (2026-10-27; the outlook had given no reason for a quiet day in
      // 1,500 J/kg and 45 kt).
      const quietReason = (Number(e.heightChangeDm) || 0) >= 4 ? 'as heights rise and the sinking air aloft keeps storms in check' : (e.cloudBaseM ?? 0) >= 1800 ? 'their cloud bases high over dry low levels' : e.moistShare < 0.25 ? 'the moist air being confined to a small part of the region' : 'the lift to start them being weak';
      // A Marginal day in air that would support organized storms says why the risk stays low (2026-11-14: "moderate
      // instability ... strong deep-layer shear will support organized storms, including supercells. There is little cap,
      // so storms should form readily" over a 5% Marginal). The reason only where the fields give one.
      const limited = marginal && e.cape >= 1000 && shearKt >= 35;
      const limitedReason = change >= 2 ? ', as heights rise aloft' : (e.cloudBaseM ?? 0) >= 1800 ? ', their cloud bases high over dry low levels' : e.moistShare < 0.25 ? ', the moist air being confined to a small part of the region' : e.cin >= 40 ? ', the cap holding over most of the warm air' : '';
      const cap = !severe ? '' : e.cin >= 100 ? 'A strong cap covers the warm air; storms will form only where fronts, the dryline or outflow lift the air through it.' : e.cin >= 40 ? (limited ? '' : 'A cap will limit storms to where the lift is strongest.') : limited ? '' : 'There is little cap, so storms should form readily.';
      const supports = limited ? `would support organized storms, including supercells, but few storms in the forecast runs become severe${limitedReason}` : `will ${shearKt >= 35 ? 'support organized storms, including supercells' : 'favour short-lived storms and clusters'}`;
      lines.push(`In the moist air, ${instability} instability (MLCAPE to ${Math.round(e.cape / 500) * 500} J/kg) and ${shear} deep-layer shear (to ${shearKt} kt) ${severe ? supports : `would ${shearKt >= 35 ? 'support organized storms' : 'favour short-lived storms'} should any form, but ${e.cin >= 40 ? 'a cap is expected to hold over most of it, and the forecast runs develop few storms and none severe' : `the forecast runs develop few storms and none severe, ${quietReason}`}`}.${cap ? ` ${cap}` : ''}`);
    }
    lines.push('');
  }

  if (severe) {
    lines.push(`...${(severeArea ?? 'the region').toUpperCase()}...`);
    // Timing from the period's start: new storms (the first tenth of them), and the fewest hours
    // holding 60% of the severe storms, and of the tornadoes.
    const from = Math.round(((o.validFromHourUtc ?? start) % 24 + 24) % 24);
    // (When storms develop: the busiest stretch of new storms. Until 2026-10-23 the first tenth of them,
    // which a few left over from the night reached at the period's start: "from about 12Z" on days
    // whose storms came late at night.)
    const going = (o.ongoing ?? 0) >= 2;
    // (With storms going at the start, their first hour is theirs, not the day's: 2026-10-24, "most likely
    // between 12Z and 13Z" and "peaking near 12Z" from the night's storms. Kept when it is all there is.)
    const later = byHour => { if (!going) return byHour; const rest = byHour.slice(); rest[from] = 0; return rest.some(v => v > 0) ? rest : byHour; };
    const begin = densestSpan(o.timing.storms, from, 0.6), tornado = spanOf(later(o.timing.tornado), from), worst0 = densestSpan(later(o.timing.severe), from, 0.5);
    // (The severe window takes in the tornado peak, so the two never disagree: 2026-10-25, "severe weather most likely
    // between 21Z and 01Z" beside "tornado risk greatest near 18Z".)
    // (Only where that keeps the window within 12 hours: a tornado peak at the period's far end had stretched it to "between
    // 12Z and 12Z", 2026-10-26.)
    const ahead = h => (h - from + 24) % 24, widened = worst0 && tornado ? { ...worst0, first: ahead(tornado.peak) < ahead(worst0.first) ? tornado.peak : worst0.first, last: ahead(tornado.peak) > ahead(worst0.last) ? tornado.peak : worst0.last } : worst0;
    const worst = widened && ahead(widened.last) - ahead(widened.first) <= 11 ? widened : worst0;
    // (Storms are said to develop no later than the severe weather starts: 2026-10-27, "develop from about 05Z" beside "severe
    // weather most likely between 04Z and 10Z", the busiest stretch of new storms falling after the first severe ones.)
    const startHour = begin && worst && !going && ahead(worst.first) < ahead(begin.first) ? worst.first : begin?.first;
    // (Storm mode from the runs' own storms, 2026-11-14; Day 3's runs have none.)
    const mode = o.fromIngredients ? '' : stormModeSentence(o, from);
    if (begin || going) lines.push(`${going ? `Storms are ongoing at the start of the period${begin ? `, and more are expected to develop from about ${clock(begin.first)} (${localTime(begin.first)})` : ''}` : `Storms are expected to develop from about ${clock(startHour)} (${localTime(startHour)})`}${worst ? `, with severe weather most likely between ${clock(worst.first)} and ${clock(worst.last + 1)}` : ''}.${mode ? ` ${mode}` : ''}`);
    else if (mode) lines.push(mode);
    // Where each hazard is greatest, by the map's own names (hazardAreaNames). The chance itself is not given: the maps
    // show the contour levels, and SPC's text does not quote them (2026-11-14; "(15% tornado area, CIG1)" until then).
    const where = hazard => o.hazardAreaNames?.[hazard] ?? `the ${partAt(o.top[hazard].x, o.top[hazard].y)} part of the region`;
    const of = hazard => (o.top[hazard] ? threat(hazard, o.top[hazard]) : null);
    const tor = of('tornado'), hail = of('hail'), wind = of('wind'), all = of('severe');
    if (all) lines.push(`SEVERE: ${sentence(all.words.split(',')[0])} ${all.verb}${all.words.includes(',') ? all.words.slice(all.words.indexOf(',')) + ',' : ','} most likely over ${where('severe')}. The hazards will be set out separately as the day comes nearer.`);
    if (tor) {
      const helicity = e && e.helicity >= 200 ? 'Strong low-level shear' : e && e.helicity >= 100 ? 'Adequate low-level shear' : 'Modest low-level shear';
      // (Only a tornado area of 5% or more is said to be favoured: 2026-10-27, "strong low-level shear and low cloud bases favour
      // tornadoes" on a 2% day whose high-helicity soundings had 2,100-2,600 m cloud bases.)
      const reasoning = o.top.tornado.level < 5 ? (e && e.cloudBaseM > 1500 ? 'High cloud bases will keep any tornado brief and isolated.' : 'Any tornado should be brief and isolated.') : e && e.helicity >= 100 && e.cloudBaseM <= 1500 ? `${helicity} and low cloud bases favour tornadoes with storms that stay on their own.` : e && e.helicity >= 100 ? `${helicity} favours tornadoes, but high cloud bases will limit them.` : o.top.tornado.level >= 10 ? 'Low-level shear is modest over much of the region, so the tornado risk is tied to where storms find stronger shear near boundaries.' : `${helicity} will limit the tornado risk.`;
      lines.push(`TORNADO: ${sentence(tor.words.split(',')[0])} ${tor.verb}${tor.words.includes(',') ? tor.words.slice(tor.words.indexOf(',')) + ',' : ','} most likely over ${where('tornado')}. ${reasoning}${tornado ? ((tornado.last - tornado.first + 24) % 24 >= 9 ? ` The tornado risk is spread through the period, greatest near ${clock(tornado.peak)} (${localTime(tornado.peak)}).` : ` The tornado risk is greatest between ${clock(tornado.first)} and ${clock(tornado.last + 1)}${(tornado.last - tornado.first + 24) % 24 >= 3 ? `, peaking near ${clock(tornado.peak)}` : ''}.`) : ''}`);
    }
    if (hail) lines.push(`HAIL: ${sentence(hail.words.split(',')[0])} ${hail.verb}${hail.words.includes(',') ? hail.words.slice(hail.words.indexOf(',')) + ',' : ','} most likely over ${where('hail')}.`);
    if (wind) lines.push(`WIND: ${sentence(wind.words.split(',')[0])} ${wind.verb}${wind.words.includes(',') ? wind.words.slice(wind.words.indexOf(',')) + ',' : ','} most likely over ${where('wind')}${o.top.wind.cig >= 2 ? `, especially where storms merge into lines${worst ? ` ${partOfDay(worst.peak)}` : ''}` : ''}.`);
    // From the runs themselves (2026-10-20; until then two runs could "agree closely").
    const spread = o.expected.tornadoes.high - o.expected.tornadoes.low, cells = o.expected.severeCells ?? { low: 0, middle: 0, high: 0 }, cellSpread = (cells.high - cells.low) / Math.max(1, cells.middle);
    const notes = [];
    // (Day 3's runs carry no storms, only the ingredients for them: their agreement is about the air, not the storms; and the
    // tornado sentence only where there is a tornado area. 2026-11-14: "the forecast runs agree closely" on a Day 3, and "the
    // higher end of the tornado threat" on a Day 2 with no tornado area.)
    const tornadoArea = hazards.includes('tornado') && (o.top.tornado?.level ?? 0) > 0;
    if (o.fromIngredients) notes.push(`This outlook is drawn from the ingredients for storms in ${o.members} forecast runs rather than from storms they ran, so where storms form and how many become severe may still change considerably.`);
    else if (o.members <= 2) notes.push(`Only ${o.members === 1 ? 'one forecast run reaches' : 'two forecast runs reach'} this far ahead, so the areas and the level of risk may still change considerably.`);
    else if (cellSpread >= 1) notes.push('The forecast runs differ widely on how widespread the severe weather will be.');
    else if (cellSpread >= 0.5) notes.push('The forecast runs differ somewhat on how widespread the severe weather will be.');
    else notes.push('The forecast runs agree closely on the extent of the severe weather.');
    if (tornadoArea && !o.fromIngredients && o.members > 2 && spread >= Math.max(6, 1.5 * o.expected.tornadoes.middle)) notes.push('They differ most on how many storms stay on their own before merging, so the higher end of the tornado threat is less certain than the lower.');
    if (o.capped) notes.push(`Some runs support a higher risk than ${label(o.highest).toLowerCase()}; it will be raised in later outlooks if the runs come together on it.`);
    lines.push('', '...UNCERTAINTY...', notes.join(' '));
  }
  return lines.join('\n');
}

// The outlook's areas as outlines (see contourShapes.js; points are shares of the map): each
// category, each hazard's contour levels and its intensity groups. An area is everything at or
// above its level, so the areas nest and are drawn from the lowest up.
export function outlookShapes(o) {
  // (Slivers smaller than half the tidying's smallest piece are left out of the drawing, contourShapes.js dropSlivers.)
  const { width, height } = o, sliver = OUTLOOK.tidy ? 0.5 * (OUTLOOK.tidy.minSqMi ?? 0) / ((o.cellMiles * width) * (o.cellMiles * height)) : 0;
  const area = inside => dropSlivers(contourRings(softenArea(inside, width, height), width, height, 0.5), sliver);
  const kept = list => list.filter(entry => entry.rings.length);
  // An intensity group's outline follows the contours it was judged on: its area is made of
  // whole contour areas, so it is traced from the same chances as they are. An area's outline
  // is part of the group's wherever being in the group changes across it (inside against the
  // contour area around it); filled by the even-odd rule, those outlines give the group's area.
  const groupRings = (hazard, group) => {
    const all = o.cigAreas?.[hazard];
    if (!all) return area(Array.from(o.cig[hazard], v => v >= group));
    // An area is in the group only where the group is still forecast after the runs' agreement and the cap took it down
    // (o.intensity), so the hatching never says more than the category it gave.
    const held = o.intensity?.[hazard], stillHeld = a => !held || a.cells.some(i => held[i] >= group);
    const inGroup = a => Math.min(a.group, highestCigAt(hazard, a.level)) >= group && stillHeld(a), rings = [];
    for (const a of all) {
      if (inGroup(a) === (a.parent >= 0 && inGroup(all[a.parent]))) continue;
      // This area's own outline: the other areas inside the same contour are put out of sight.
      const own = new Uint8Array(width * height); for (const i of a.cells) own[i] = 1;
      const field = Float32Array.from(o.chance[hazard], (v, i) => (v >= a.level - 1e-9 && !own[i] ? a.level - 1 : v));
      rings.push(...contourRings(field, width, height, a.level));
    }
    return rings;
  };
  const shapes = { category: kept(WORLD_RISK_ORDER.slice(1).map(key => ({ key, rings: area(o.category.map(c => rank(c) >= rank(key))) }))) };
  for (const hazard of o.hazards) shapes[hazard] = {
    levels: kept(OUTLOOK.levels[hazard].map(level => ({ level, rings: dropSlivers(contourRings(o.chance[hazard], width, height, level), sliver) }))),
    groups: kept(Array.from({ length: WORLD_MAX_CIG[hazard] }, (_, k) => ({ group: k + 1, rings: groupRings(hazard, k + 1) })))
  };
  return shapes;
}

// A compact, serializable copy for the pages: the areas as outlines, never the chances themselves.
export function publicOutlook(o) {
  return {
    shapes: outlookShapes(o),
    day: o.day, hazards: o.hazards, status: 'issued', issuedHourUtc: o.issuedHourUtc, validFromHourUtc: o.validFromHourUtc, validToHourUtc: o.validToHourUtc, updateHours: OUTLOOK.updateHours[o.day], issueTimesUtc: OUTLOOK.issueTimesUtc[o.day], seed: o.seed, members: o.members,
    width: o.width, height: o.height, cellMiles: o.cellMiles, highest: o.highest, leading: o.leading, areas: o.areas, top: o.top,
    category: o.category.map(rank), categories: WORLD_RISK_ORDER, labels: WORLD_RISK_LABELS,
    cig: Object.fromEntries(o.hazards.map(hazard => [hazard, Array.from(o.cig[hazard])])),
    thunder: Array.from(o.thunder, v => Math.round(v * 100)), thunderLevel: Math.round(100 * OUTLOOK.thunderShare),
    levels: OUTLOOK.levels, maxCig: WORLD_MAX_CIG, cigMeaning: CIG_MEANING,
    timing: o.timing, environment: o.environment, discussion: o.discussion
  };
}
