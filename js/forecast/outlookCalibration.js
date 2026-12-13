// Calibration of the outlooks' chances (agenda step 5 of the 2026-10-16 plan). The runs'
// average chance of a hazard near a place is not the chance it then happens there: averaged and
// spread out, the runs' chances run low (a Day 1 area at 30% for tornadoes verified about half
// the time), so Moderate was issued on 8% of days that verified Moderate on 20%. As forecast
// centres do with their guidance, the raw chance is mapped to the chance that verified, from a
// record of outlooks set against what happened (scripts/outlook-verify.mjs --calibration-data;
// fitted by scripts/fit-outlook-calibration.mjs): for each outlook day and hazard, points
// [raw chance, chance that verified] (percent), joined by straight lines, never falling. This
// changes what is issued, never the weather. A hazard with no points is issued as it is.
// Fitted 2026-10-17 on 40 mornings (seeds 1-8, 5 each) with the climate of that day and checked
// on 40 others (seeds 9-16): Day 1 and Day 2 only. Day 3, made from two runs, did not carry over
// to other seeds when tried (2026-10-16: its higher levels verified at half their value), so it is
// issued as it is.
// Refitted 2026-10-21 (again, after the physical tornado ratings and the tornado groups judged
// by wind) on 100 mornings (seeds 1-20, 5 each) with that day's climate (hail melting, the
// stronger mesocyclones): the record had drifted, 45% hail and wind areas verifying about 62% and
// 30-35% tornado areas 57% on Day 1.
// Refitted 2026-10-22 on 100 mornings (seeds 1-20, 5 each) after the later sunset, the surface
// inhibition and the tornado rate of 2026-10-21: with the 2026-10-21 table Day 1 30% tornado areas
// verified 48% and 45% ones 75%, and Day 2 was too low on 36% of days. Day 3 is still issued as it is.
// Refitted again 2026-10-23 on 100 mornings (seeds 1-20, 5 each), after the review fixes (hatching by
// contour ring, gusts with the outflow surge, wind reports, tornado strength by STP); before that on 70 mornings (seeds 1-10, 4 each, and 21-30, 3 each) after the jet stream and the storm changes of
// docs/FIX-PLAN-2026-10-22.md (group 3), with hail and wind now verified by reports (truth.js): with the
// 2026-10-22 table Day 1 45% hail areas verified 75% and 45% wind areas 80%.
// Refitted 2026-10-24 on the same 100 mornings, after the regional air stopped lagging the large-scale
// air (RegionalAtmosphere carryDeparture), the ground column's weight, the line winds' cores and the
// truth's tornadoes judged by their damage ratings (verification/truth.js).
// Refitted 2026-10-24 again on the same 100 mornings after the EF4 damage indicators (TornadoEngine).
// Refitted 2026-10-24 (third time) after the 850 mb moisture share, the 850-700 mb adjustment and the
// truth's tornado tracks rated whole again.
// Refitted 2026-10-24 (fourth time) after the tornado tracks cut to their life, the cold dome capped at
// 750 mb, fewer left-movers and line joins that glide.
// Refitted 2026-10-24 (fifth time): Day 3 from the ingredients for storms (DayOneOutlook INGREDIENTS; its raw
// chance verified close to itself: 35% 33%, 45% 46%), and day1update, the Day 1 issued after the day is under
// way, fitted on the 18Z and 00Z issues of 50 days (seeds 1-10, outlook-updates-verify --calibration-data).
// (Refitted 2026-10-25 from data/outlook-archive/fit-2026-10-24 by scripts/refit-from-archive.mjs.)
// (Refitted 2026-10-25 from data/outlook-archive/fit-2026-10-25 by scripts/refit-from-archive.mjs.)
// (Refitted 2026-10-25 from data/outlook-archive/fit-2026-10-25b by scripts/refit-from-archive.mjs.)
// (Refitted 2026-10-26 from data/outlook-archive/fit-2026-10-25c by scripts/refit-from-archive.mjs.)
// (Refitted 2026-10-26 from data/outlook-archive/fit-2026-10-26 by scripts/refit-from-archive.mjs.)
// (Refitted 2026-10-26 from data/outlook-archive/fit-2026-10-26b by scripts/refit-from-archive.mjs.)
// (Refitted 2026-10-26 from data/outlook-archive/fit-2026-10-26c by scripts/refit-from-archive.mjs.)
// (Refitted 2026-10-26 from data/outlook-archive/fit-2026-10-26d by scripts/refit-from-archive.mjs.)
// (Refitted 2026-10-26 from data/outlook-archive/fit-2026-10-26d by scripts/refit-from-archive.mjs.)
// (Refitted 2026-10-27 from data/outlook-archive/fit-2026-10-26e by scripts/refit-from-archive.mjs.)
// (Refitted 2026-10-27 from data/outlook-archive/fit-2026-10-26f by scripts/refit-from-archive.mjs.)
// (Refitted 2026-10-27 from data/outlook-archive/fit-2026-10-27a by scripts/refit-from-archive.mjs.)
// (Refitted 2026-10-27 from data/outlook-archive/fit-2026-10-27b by scripts/refit-from-archive.mjs.)
// (Refitted 2026-10-27 from data/outlook-archive/fit-2026-10-27c by scripts/refit-from-archive.mjs.)
// (Refitted 2026-10-27 from data/outlook-archive/fit-2026-10-27d by scripts/refit-from-archive.mjs.)
// (Refitted 2026-10-29 from data/outlook-archive/fit-2026-10-28-cheap by scripts/refit-from-archive.mjs.)
// (Refitted 2026-10-29 from data/outlook-archive/fit-2026-10-29 by scripts/refit-from-archive.mjs.)
// (Refitted 2026-11-06 from C:/Users/alex1/.claude/jobs/f592f53b/tmp/stepfix/arch-after by scripts/refit-from-archive.mjs.)
// (Refitted 2026-11-06 from C:/Users/alex1/.claude/jobs/f592f53b/tmp/i2i3/arch-all by scripts/refit-from-archive.mjs.)
// (Refitted 2026-11-06 from C:/Users/alex1/.claude/jobs/f592f53b/tmp/refit2/arch by scripts/refit-from-archive.mjs.)
// (Refitted 2026-11-07 from C:/Users/alex1/.claude/jobs/f592f53b/tmp/fc/fit-2026-11-07 by scripts/refit-from-archive.mjs.)
// (2026-12-12, Day 1 and Day 2 only: halfway between the table above and a refit to the practically perfect chance
// (fit-outlook-calibration.mjs --target pp, 40 mornings, seeds 1-8 x 5), point by point. The chances had been fitted to hits
// within 10 miles, but days verify by the practically perfect chance (truth.js), which only dense reports lift to 30-45%: a
// raw 34% tornado chance was issued 60% (now 46%) and Enhanced+ drawn over 21% of the map against 11% verified. The full
// refit drew it over 9% but never issued Moderate. On seeds 41-45 x 3 (unseen), halfway: Enhanced+ 15% of the map, Moderate
// on 20% of Day 1s (27% verified), too high / too low 33 / 33% (was 40 / 27), Day 2 right 60% (40), issued Brier skill
// 1-3 points lower. day1update and Day 3 are left as they were.)
// (2026-12-12, later: day1update's tornado row is day1's again, as the owner chose on 2026-11-16; it had kept the old Day 1
// row when Day 1 went halfway to the practically perfect calibration, so a raw 34% tornado chance was issued 46% in the
// morning and 60% at the updates. Its wind and hail rows stay: on 9 updated days (seeds 1-5) they sit near a practically
// perfect fit (estimated from the updates' hits by Day 1's ratio of practically perfect chance to hits in each bin), and
// halfway to it scored level on seeds 41-42 x 2 (the four updates right 38 -> 44% of the time, Brier skill within a point).)
export const CALIBRATION = Object.freeze({"day1":{"tornado":[[1.5,1.3],[2.7,3.0],[4.2,4.5],[6.1,7.2],[8.7,11.1],[11.2,15.5],[13.6,19.2],[17.2,24.2],[17.5,24.7],[22.2,29.9],[22.3,30.0],[27.3,39.4],[27.4,39.5],[33.9,46.1],[34.4,46.7],[44.1,55.9],[44.6,56.5],[57.3,69.4]],"wind":[[1.5,1.1],[2.7,1.7],[4.2,2.9],[6.2,4.6],[8.7,8.5],[11.2,11.6],[13.7,14.6],[17.4,20.4],[22.4,29.0],[22.5,29.2],[27.4,36.2],[27.6,36.4],[34.5,45.6],[34.6,45.8],[44.4,58.7],[44.5,58.8],[54.3,69.6],[54.5,69.8],[65.7,78.2],[67.2,79.7],[78.8,92.5]],"hail":[[1.5,0.8],[2.7,1.9],[4.2,3.5],[6.2,5.3],[8.7,8.1],[11.2,10.7],[13.7,13.6],[17.4,18.6],[17.5,18.8],[22.4,26.6],[27.4,35.0],[34.7,45.1],[44.5,57.9],[44.6,58.1],[54.6,69.7],[66.2,80.0],[67.1,80.7],[77.9,89.1],[82.4,93.6]]},"day2":{"tornado":[[1.4,1.4],[1.5,1.6],[2.7,3.1],[4.1,5.4],[4.2,5.5],[6.1,8.8],[6.2,8.9],[8.6,13.5],[8.7,13.6],[11.1,17.1],[11.2,17.3],[13.6,21.5],[13.7,21.6],[17,25.6],[17.2,25.8],[22.3,37.3],[24.3,38.5],[27.3,40.7],[34.2,52.4]],"wind":[[1.5,1.3],[2.7,2.3],[4.2,3.9],[6.2,6.0],[8.7,9.8],[11.2,13.2],[13.7,16.6],[17.4,23.3],[17.5,23.5],[22.4,31.8],[27.2,38.2],[27.3,38.3],[33.9,46.2],[34.8,47.5],[43.7,59.3],[44.9,60.4],[53.6,69.0],[53.9,69.3],[66.9,86.6]],"hail":[[1.5,2.6],[2.7,3.9],[4.2,5.0],[6.2,6.4],[8.7,9.2],[11.2,12.8],[11.3,12.9],[13.7,15.6],[17.4,21.1],[22.4,30.2],[27.3,36.5],[27.4,36.7],[34.4,46.6],[34.5,46.7],[44.3,59.3],[44.7,59.8],[54.2,71.1],[54.3,71.3],[65.2,83.3],[68.3,87.0]]},"day3":{"severe":[[0.6,8.1],[1.5,10.3],[2.8,16],[4.2,16.9],[6.2,18.9],[8.7,26.9],[11.2,29.7],[13.7,35],[17.1,39.2],[22.3,41.9],[27.1,59.2],[33.6,72.6],[44.3,86.1]]},"day1update":{"tornado":[[1.5,1.3],[2.7,3.0],[4.2,4.5],[6.1,7.2],[8.7,11.1],[11.2,15.5],[13.6,19.2],[17.2,24.2],[17.5,24.7],[22.2,29.9],[22.3,30.0],[27.3,39.4],[27.4,39.5],[33.9,46.1],[34.4,46.7],[44.1,55.9],[44.6,56.5],[57.3,69.4]],"wind":[[1.5,0.6],[2.7,0.9],[4.2,2.4],[6.2,3.1],[8.7,4.7],[11.2,8.1],[13.7,12.5],[17.3,18],[22.3,28.4],[27.5,33.7],[34.4,43.2],[44.8,58.7],[54.6,71.1],[66.3,83.9],[78.6,94.3]],"hail":[[1.5,0.7],[2.7,1.5],[4.2,1.8],[6.2,3.8],[8.7,7.2],[12.3,11.8],[17.4,14.1],[22.4,23.2],[27.4,34.4],[34.7,39],[44.8,53],[54.8,69.6],[67,86],[80,95.7]]}});

// Intensity groups (2026-10-21): for each outlook day and hazard, the share of the runs whose own
// reports in a contour area reach group g that a group needs to be drawn there, set where the group
// then verified there more often than not (scripts/fit-cig-calibration.mjs, from outlook-verify
// --cig-data). Without an entry an area takes its median run's group and the runs' agreement
// (OUTLOOK.groupAgreement), as before. Fitted 2026-10-21 on the same 100 mornings, the tornado
// groups by the EF of the tornadoes' peak wind (verification/truth.js); groups with fewer
// than 40 areas there keep the agreement they needed before, and 1.01 is never.
// Refitted 2026-10-22 on the same 100 mornings as the chances above (with them): with the 2026-10-21
// shares Day 1 drew tornado CIG1 on 52% of outlooks against 19% verified.
// Refitted again on the same 100 mornings. Day 1 tornado CIG2 (EF3+) verified 50% at 3 of 8 runs and
// CIG3 (EF4+) 76%, so both are drawn from 3 of 8 (the fit would hold them to CIG1's 5 of 8, as a
// higher group never asks less; the user wants the top groups drawn boldly, and the data bears it).
// (On 70 mornings both had come out never.) Set by hand instead
// (the user's choice, 2026-10-23): the top groups are drawn more boldly, as forecasters do for the
// most dangerous days, CIG2 (EF3+) from 2 of 8 runs and CIG3 (EF4+) from 3 of 8, so they appear now
// and then; about half the CIG2 areas then verify.
// Refitted 2026-10-24 with the tornadoes judged by their damage ratings (truth.js). Day 1 tornado CIG1
// (EF2+) verified 64% from 4 of 8 runs; CIG2 (EF3+) about a quarter of the time at 1-2 of 8 (the fit:
// never), and is drawn from 4 of 8, as boldly as CIG1 allows, so that it appears now and then (the
// user's wish); CIG3 (EF4+) is never drawn, as no tornado was rated EF4 in 40 days of this world.
// Day 2 tornado CIG1 never verified more often than not (45% at 6 of 8). Hail CIG2 (3.5 in) never.
// Refitted 2026-10-24 again, after the EF4 damage indicators: Day 1 tornado CIG1 verified 53-87% from 3 of
// 8 runs; CIG2 about a quarter of the time at 1-2 of 8 (the fit: never), drawn from 3 of 8, as boldly as
// CIG1 allows (the user's wish); CIG3 (EF4+), now rated now and then (verified on 7% of mornings), had
// too few areas to fit and is drawn where 6 of 8 runs have it, so it appears on the most extreme days.
// Hail CIG2 (3.5 in) verified 83% at 4 of 8 (12 areas).
// Refitted 2026-10-24 (third time): Day 1 tornado CIG1 verified 73% from 5 of 8 runs (45% at 2 of 8);
// CIG2 33-39% at 1-2 of 8 (the fit: never), drawn as boldly as CIG1 allows (the user's wish); CIG3 too few
// areas, 6 of 8 as before. Hail CIG1 from 2 of 8 (59%), CIG2 from 4 of 8 (67%).
// Refitted 2026-10-24 (fourth time): Day 1 tornado CIG1 verified 60-63% from 3 of 8 runs; CIG2 10% (the
// fit: never), drawn with CIG1 (the user's wish); CIG3 too few areas, 6 of 8. Hail CIG1 77% from 3 of 8, CIG2
// 57% at 2 of 8, drawn with CIG1. Day 2 tornado CIG1 53% from 4 of 8.
// (Refitted 2026-10-25 from data/outlook-archive/fit-2026-10-24 by scripts/refit-from-archive.mjs, with the user's tornado-group rule.)
// (Refitted 2026-10-25 from data/outlook-archive/fit-2026-10-25 by scripts/refit-from-archive.mjs, with the user's tornado-group rule.)
// (Refitted 2026-10-25 from data/outlook-archive/fit-2026-10-25b by scripts/refit-from-archive.mjs, with the user's tornado-group rule.)
// (Refitted 2026-10-26 from data/outlook-archive/fit-2026-10-25c by scripts/refit-from-archive.mjs, with the user's tornado-group rule.)
// (Refitted 2026-10-26 from data/outlook-archive/fit-2026-10-26 by scripts/refit-from-archive.mjs, with the user's tornado-group rule.)
// (Refitted 2026-10-26 from data/outlook-archive/fit-2026-10-26b by scripts/refit-from-archive.mjs, with the user's tornado-group rule.)
// (Refitted 2026-10-26 from data/outlook-archive/fit-2026-10-26c by scripts/refit-from-archive.mjs, with the user's tornado-group rule.)
// (Refitted 2026-10-26 from data/outlook-archive/fit-2026-10-26d by scripts/refit-from-archive.mjs, with the user's tornado-group rule.)
// (Refitted 2026-10-26 from data/outlook-archive/fit-2026-10-26d by scripts/refit-from-archive.mjs, with the user's tornado-group rule.)
// (Refitted 2026-10-27 from data/outlook-archive/fit-2026-10-26e by scripts/refit-from-archive.mjs, with the user's tornado-group rule.)
// (Refitted 2026-10-27 from data/outlook-archive/fit-2026-10-26f by scripts/refit-from-archive.mjs, with the user's tornado-group rule.)
// (Refitted 2026-10-27 from data/outlook-archive/fit-2026-10-27a by scripts/refit-from-archive.mjs, with the user's tornado-group rule.)
// (Refitted 2026-10-27 from data/outlook-archive/fit-2026-10-27b by scripts/refit-from-archive.mjs, with the user's tornado-group rule.)
// (Refitted 2026-10-27 from data/outlook-archive/fit-2026-10-27c by scripts/refit-from-archive.mjs, with the user's tornado-group rule.)
// (Refitted 2026-10-27 from data/outlook-archive/fit-2026-10-27d by scripts/refit-from-archive.mjs, with the user's tornado-group rule.)
// (Refitted 2026-10-29 from data/outlook-archive/fit-2026-10-28-cheap by scripts/refit-from-archive.mjs, with the user's tornado-group rule:
// the first fit with the cheap runs (Day 1 8 full + 24 cheap, Day 2 4 + 12; OUTLOOK.cheapPerMember) and with the
// truth stepped as the server steps the live world. On those 100 mornings Day 1 went from right on 48% of days
// (37% too high) to 61% (23% too high). day1update was refitted 2026-11-15 (scripts/outlook-updates-verify.mjs --calibration-data, seeds 41-46 x 3 days, the
// server's 16:30Z, 20Z and 01Z updates, raw chances of the short-range model's way: 1 run of the live air + 7 cheap; checked on
// the perturbed runs the server uses, 8 + 24 cheap): the 2026-10-24 table pulled middle chances down about threefold
// (wind 22% raw to 9%), so updates fell a category low; on held-out seeds 47-52 the refit took the 20Z issue's highest
// category right 39% -> 61% (too low 56% -> 28%) and raised Brier skill at every update.)
// (2026-11-16, the owner's choice: day1update's tornado row is day1's. The 2026-11-15 fit read the perturbed runs' tornado
// chances about half as high as they verified, being made from short-range runs: raw 6% verified 7.8% on seeds 53-56, where
// day1 gives 8.6% and that fit 2.9%; RMS against what happened 1.08 with day1, 2.16 with the fit. For wind and hail a
// perturbed-run fit agrees with it (wind 22% raw -> 28.1 and 28.4, hail 16-17% -> 14.5 and 14.1), so those rows stay.)
// (Kept 2026-10-29: the refit on fit-2026-10-29 asked 3/8 runs for Day 1 tornado CIG2/CIG3 and cut Day 1 Moderate+High from 25% to 18% of days, 24% verified.)
// (2026-11-07: Day 3 any severe hatched where all its runs reach CIG1, judged with OUTLOOK.ingredientCigBounds; fit-new seeds 1-20:
// Day 3 right 48 -> 52%, too high 10%. Day 2 kept: the fitted hail 0.375 / tornado CIG2 0.375 lowered Day 2 to 51%.)
// (2026-11-14, the owner's wish that Enhanced be a little more common than Moderate: Day 1 hail CIG1 needs 6/8 runs (was 4/8);
// Day 1 Enhanced 32% -> 37% of days, Moderate 34% -> 28% (verified 35 / 29%), right 73% -> 70%, misses lean low.)
// (2026-11-14: Day 2 tornado CIG2 needs 2 of its 4 runs (was 1): Day 2 High 9% -> 3% of days with OUTLOOK.caution.)
// (2026-11-14: Day 1 tornado CIG2/CIG3 need 3/8 runs, with the gates off. On 80 unseen mornings (seeds 41-60) every forecast High
// that verified lower was a tornado High (30-60% with the EF2+/EF3+ hatch); 3/8 cut Day 1 High from 21% to 15% of days
// (verified 10%) and raised the day right from 65% to 69%; 4/8 matched the count but kept Highs in the wrong places.)
// (2026-12-12: Day 1 wind groups drawn at Day 2's shares, 5/8, 6/8 and 7/8 of the runs (were never, 1.01). In 30 Day 1s (seeds 41-50
// x 3) no wind group was drawn and 3 verified, one a CIG3 that made a High day; drawn, the highest category was right 57 -> 60%
// (46-50: 60 -> 67%, 41-45 unchanged) with place-by-place scores level or better, at any share from 3/8 to 5/8.)
export const CIG_SHARE = Object.freeze({"day1":{"wind":[0.625,0.75,0.875],"hail":[0.75,0.875],"tornado":[0.25,0.375,0.375]},"day2":{"wind":[0.625,0.75,0.875],"hail":[1.01,1.01],"tornado":[0.25,0.5,0.75]},"day3":{"severe":[1.0]}});

// The intensity groups of hail and wind weighed with the environment (2026-11-08; DayOneOutlook.js significantHailParameter and
// derechoCompositeParameter): for each day, hazard and group, [a, b, c, field] of a logistic fit of whether the group verified
// in a contour area on the share of the runs reaching it there and ln(1 + the area's composite) (scripts/fit-cig-environment.mjs
// from outlook-verify --cig-rows). A group with an entry is drawn where the fit gives one half or more and a run reaches it;
// without one, CIG_SHARE as before. Tornado groups never take one.
// Fitted 2026-11-08 on tmp/d23/fit-sig (seeds 1-20 x 5) and not installed: the environment lowered the deviance only a little
// (Day 1 hail CIG1 176.7 -> 172.7, wind CIG1 45.6 -> 42.8, Day 2 hail 148.7 -> 146.0; hail CIG2 and wind CIG2-3 too rare to fit).
// With it, Day 1 right 70 -> 69% (seeds 1-20) and 57 -> 57% (41-50), but Moderate went the wrong way on 41-50 (33 -> 37%, 20%
// verified) and hail CIG1 was drawn on 33% of them against 17% verified. The fit was
// {"day1":{"hail":[[-6.341,6.012,2.256,"envMax"]],"wind":[[-9.938,7.222,1.826,"envMax"]]},"day2":{"hail":[[-6.011,4.402,2.395,"envMax"]]}}.
export const CIG_ENVIRONMENT = Object.freeze({});

import { PROBABILITY_LEVELS } from './spcOutlookRules.js';

// The calibrated chance (percent) for a raw one. It may lower a chance as far as the record says,
// but raise it by one contour level at most above the level the runs themselves reach, and not at
// all into a level from GUARD_LEVEL up (where Moderate and High come from): those the runs must
// reach themselves (2026-10-17; uncapped, and with one level allowed everywhere, Day 1 issued High
// on 10% of mornings against 5% that verified, and a false High costs players' trust).
// Any severe (Day 3) is guarded from 60 (2026-11-07; 45 until then): its Moderate needs 60 with CIG1 (45 with CIG2, which Day 3
// never draws, WORLD_MAX_CIG), so a guard at 45 kept every Day 3 below Enhanced (seeds 1-20: SLGT on 97% of mornings,
// with places at the 43% the guard held them to verifying 51%).
const GUARD_LEVEL = { tornado: 30, wind: 45, hail: 45, severe: 60 };
// guard: false lifts both limits (for scoring the outlooks without them, DayOneOutlook.js OUTLOOK.gates).
export function calibrateChance(day, hazard, raw, table = CALIBRATION, { guard = true } = {}) {
  const calibrated = curve(day, hazard, raw, table), levels = PROBABILITY_LEVELS[hazard];
  if (!(calibrated > raw) || !levels || !guard) return calibrated;
  const reached = levels.filter(level => raw >= level - 1e-9).length;   // contour levels the raw chance reaches
  let next = reached;   // the index of the next level up, which the chance may reach
  if (next < levels.length && levels[next] >= (GUARD_LEVEL[hazard] ?? Infinity)) next = reached - 1;   // stay within the level reached
  const ceiling = next + 1 < levels.length ? levels[next + 1] - 0.01 : Infinity;
  return Math.min(calibrated, ceiling);
}

function curve(day, hazard, raw, table) {
  const points = table[day]?.[hazard];
  if (!points?.length || !(raw > 0)) return raw;
  if (raw <= points[0][0]) return raw * points[0][1] / Math.max(1e-6, points[0][0]);
  for (let k = 1; k < points.length; k++) if (raw <= points[k][0]) { const [x0, y0] = points[k - 1], [x1, y1] = points[k]; return y0 + (y1 - y0) * (raw - x0) / Math.max(1e-6, x1 - x0); }
  // Past the fitted data the runs' own chance, never less than the last fitted value (2026-11-05: until then held at the
  // last value, so a fit from days whose raw tornado chance never passed 23% capped the tornado chance at 26% for good).
  return Math.min(100, Math.max(points.at(-1)[1], raw));
}

// The category cutoffs fitted for I3 (OUTLOOK.ensemble method 'nmep', sigmaKm day1 32 / day2 48, with its own chances' table)
// on 2026-11-06 (scripts/fit-category-cutoffs.mjs; fit seeds 1-30, 84 Day 1 and 54 Day 2 outlooks; docs/research/OUTLOOKS-MDS-WATCHES.md
// section 8): each contour level counts for the category only at about twice its chance (Day 1 x2.15-2.4, Day 2 x1.6-2.0).
// Not in use: OUTLOOK.categoryCutoffs is null. To try I3 with it, set OUTLOOK.ensemble to { method: 'nmep', sigmaKm: { day1: 32,
// day2: 48 } }, OUTLOOK.categoryCutoffs to CATEGORY_CUTOFFS_NMEP, and the calibration to CALIBRATION_NMEP below.
export const CATEGORY_CUTOFFS_NMEP = Object.freeze({"day1":{"tornado":{"2":4.8,"5":12,"10":24,"15":36,"30":72,"45":108,"60":144},"wind":{"5":10.8,"15":32.3,"30":64.5,"45":96.8,"60":129,"75":161.3,"90":193.5},"hail":{"5":11.3,"15":33.8,"30":67.5,"45":101.3,"60":135}},"day2":{"tornado":{"2":3.2,"5":8,"10":16,"15":24,"30":48,"45":72,"60":96},"wind":{"5":8.5,"15":25.5,"30":51,"45":76.5,"60":102,"75":127.5,"90":153},"hail":{"5":10,"15":30,"30":60,"45":90,"60":120}}});
// I3's own chances' table, fitted with it on the same 84 mornings (day1update and Day 3 as in CALIBRATION). Not in use.
export const CALIBRATION_NMEP = Object.freeze({ ...CALIBRATION, ...{"day1":{"tornado":[[1.5,1.5],[2.7,2.5],[4.2,4.2],[6.2,6.4],[8.7,7.6],[11.2,10.9],[13.7,12.7],[17.4,17.4],[22.3,23.8],[27.4,27.5],[34.5,36.5],[44.6,49.9],[54.5,57.7],[68.4,74.2]],"wind":[[1.5,0.4],[2.7,1.4],[4.2,2.7],[6.2,3.9],[8.7,5.8],[11.2,7.8],[13.7,11.5],[17.4,16.8],[22.5,22.9],[27.5,27.8],[34.9,35.8],[45,48.6],[54.7,59.9],[66.9,72.8],[82.7,87.8]],"hail":[[1.5,0.7],[2.7,1],[4.2,2],[6.2,2.9],[8.7,5.4],[11.2,7.6],[13.7,11.5],[17.4,16.4],[22.5,22.3],[27.4,27.4],[35,36.3],[44.8,47.9],[55,59.9],[67.1,73.5],[86.4,91.4]]},"day2":{"tornado":[[1.5,1.5],[2.7,3],[4.2,4.7],[6.1,5.9],[8.7,8.7],[11.2,11.5],[13.7,14.9],[17.3,18.2],[22.3,24.9],[27.4,32.7],[34.3,44.7],[44.4,59.4],[55.1,67.6]],"wind":[[1.5,1.1],[2.7,1.8],[4.2,3.4],[6.2,5],[8.7,7.5],[11.2,9.8],[13.7,14.4],[17.4,18.5],[22.4,22.3],[27.4,28.9],[34.6,38.9],[44.7,52.4],[54.5,59.2],[65.6,69.3],[78.4,87.7]],"hail":[[1.5,1.2],[2.7,2.1],[4.2,3.4],[6.2,6.4],[8.7,7.4],[11.2,9.1],[13.7,12.6],[17.4,18],[22.4,20.8],[27.4,26.2],[34.8,35.5],[44.7,50],[54.8,62],[66.9,72.1],[81.6,92.1]]},"day3":{"severe":[[1.5,6.9],[3.6,9.4],[6.2,15.1],[8.7,21.8],[11.2,32.2],[13.7,38.8],[19,38.9],[27.1,59.2],[34.5,62]]}} });
