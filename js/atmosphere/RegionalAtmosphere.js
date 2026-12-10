// Regional layer of the redesigned atmosphere (stage 2 of docs/ATMOSPHERE-REDESIGN.md): the
// 500 x 500 mile map as a window in the quasi-geostrophic model. The outer model supplies
// balanced winds, the temperature of the troposphere and the surface pressure pattern. This
// layer adds, as processes on the 10-mile grid:
//   - terrain rising to the west, and the mountains beyond it that block the low-level westerly;
//   - the thermal low over the hot high ground and the lee trough, with the southerly
//     low-level wind in balance with them;
//   - air masses carried by the wind: low-level temperature and moisture (Gulf air entering
//     from the south) and the hot, dry, deeply mixed air that forms over the high terrain and
//     overruns the moist layer at 700 mb (the cap);
//   - a mixed boundary layer with a daily heating cycle: it deepens through the day, and where
//     it grows deeper than the moist layer (shallow over the high ground) it mixes dry air to
//     the surface: the dryline;
//   - the night-time low-level jet: once the surface decouples at sunset the wind above it is
//     freed from friction and swings around its balanced value (inertial oscillation).
// It fills the same cells the storm engine and the soundings read.
import { Atmosphere } from '../atmosphere.js';
import { updateCellDiagnostics } from '../sounding.js';
import { clamp } from '../scenarios/math.js';
import { coldPoolDepthForDeficitK } from '../storms/ColdPool.js';

const KT = 1.943844, KAPPA = 0.2857, RD = 287, GRAVITY = 9.81, DAY = 86400, RHO_AIR = 1.2, LATENT_HEAT = 2.5e6;
const kelvinToF = k => (k - 273.15) * 9 / 5 + 32;
const ramp = (value, low, high) => clamp((value - low) / (high - low), 0, 1);

export const REGIONAL_DEFAULTS = Object.freeze({
  columns: 50, rows: 50, cellKm: 16.09344,
  utcOffsetHours: -6,
  // The day, in local solar time (clocks there read CDT, an hour later): sunrise and sunset, and how
  // long after sunrise the ground starts heating the air and before sunset it stops. (2026-10-21:
  // 5 and 19, a late-spring day, with 0.75. Until then the heating ran from 6:30 to 17:00, a
  // winter's day: the air decoupled near 6 pm CDT, an hour and a half early.)
  sunriseLocal: 5, sunsetLocal: 19, heatingLagHours: 0.75,
  // Terrain: High Plains rising to the west (m above sea level).
  terrainEastM: 300, terrainWestM: 1500, terrainShape: 1.25,
  // Reference state at the map centre for a warm-season Plains air mass.
  // (302.5 to 301 on 2026-10-16, with Gulf air back at 16 g/kg: the warm sector ran at 85 F over
  // 66 F, cloud bases near 1,500 m and the tornado parameter low; now about 83 F over 67 F.)
  airMassThetaK: 301,                 // potential temperature of the low-level air mass
  plateauWarmthK: 11,                 // the air over the high ground is hotter (and deeply mixed)
  // Lee trough: westerly flow descending the high ground lowers the pressure along its foot;
  // the low-level wind east of it turns southerly. (The outer model has no mountains, so this
  // part is set here. The thermal low over the hot plateau is not set: it follows from the
  // temperature of the low-level air, see thermalBalance.)
  // leeTroughColumn 0.2 to 0.39 on 2026-10-16: the axis along the foot of the high ground at
  // the map's western edge (ground near 1,000 m, where lee troughs lie over the Plains) instead
  // of 80 km west of the map, where neither it nor the lows that form in it could be seen.
  // (2026-10-26: leeTroughFlowHpa 4 to 8, mixedLayerTurnDeg 10 to 20, surfaceBackingNightDeg [20, 40] to [30, 50], set to the wind
  // directions of real 7 pm warm-sector soundings with 500 mb winds of 35 kt or more: surface / 850 / 500 mb 155 / 193 / 241
  // degrees, where the engine had 175 / 207 / 233. The low-level shear ran nearly along the deep shear (17 degrees apart against
  // 52), the critical angle was 51 against 78, and 0-1 km helicity at a given deep shear about half the real. The cuts of
  // 2026-10-16 had been made, against no observations, to bring helicity down. Now 159 / 196 / 236.)
  // (leeTroughFlowHpa 8 to 11 on 2026-10-28, the outbreak climate: a deeper lee trough backs the low-level wind and
  // strengthens the low-level jet, so the warm sector has strong low-level helicity on most days.)
  leeTroughFlowHpa: 11, leeTroughColumn: 0.39, leeTroughWidthKm: 450, leeFlowMs: 15,
  // Lee cyclogenesis: where the outer model's ascent (an approaching trough) crosses the lee
  // trough, air descending the slope is stretched and the trough deepens there, by up to
  // leeCycloneGain of its depth at leeCycloneAscentKh, into a closed low.
  leeCycloneGain: 0.5, leeCycloneAscentKh: 0.2, leeCycloneOuterLowHpa: [4, 12],
  // Cyclone development on the fronts (Petterssen's): where the outer model's ascent (an
  // approaching trough) reaches a low-level baroclinic zone, the surface pressure falls at
  // cycloneGainHpa per hour for each K/h of ascent, in full where the air-mass contrast is
  // cycloneFrontK100[1] K per 100 km or more (none below [0]). The fall moves with
  // cycloneSteeringShare of the 700 mb wind, fills over cycloneFillHours, and its pressure
  // spreads over cycloneSmoothingCells. (2026-10-19: the outer model's lows are broad and lay
  // off the map; with nothing to deepen them on the fronts, no closed low was ever on the map
  // and fronts met with no low at their junction.) (2026-10-20: smoothing 3 to 6 cells, the deformation
  // radius the other low-level pressure follows: on seed 1357 the fall reached 17 hPa in a low about
  // 50 km across, its balanced wind 188 kt at 850 mb, and 4,760 cell-hours over 70 kt; now 141, at most
  // 76 kt, with closed lows on the map in 14 of 73 hours (16 before). Fading the fall under an outer
  // low as well cut the jet further but left closed lows in 4 hours; not kept.)
  // Cloud (2026-10-19), from the fields, as shares of the sky 0-1, and what it does to the sun's
  // heating and the night's cooling. Low: stratus where the air near the ground is within
  // stratusSpreadK of saturation (none at the first, overcast at the second), fair-weather
  // cumulus (up to cumulusShare) once the mixed layer reaches its cloud base, and cloud where 850
  // mb is more humid than cloudRh (Sundqvist's scheme). Mid: the outer model's ascent
  // (midAscentKh), less where the dry lid is. High: cirrus with stronger ascent (highAscentKh)
  // and storms' anvils, carried by the 250 mb wind and thinning over anvilHours. Heating is cut by
  // heatingCloudCut of each layer's share, the night's cooling by coolingCloudCut.
  // Night stratus: overcast once the stirred night layer reaches stratusDeckM past its LCL (a
  // mixed layer saturated over its top ~150 m holds a continuous deck; added 2026-11-16, when no
  // seed had stratus under open sky at dawn, as windy-night air stays nightSpreadK short at the ground).
  stratusDeckM: 150,
  stratusSpreadK: [1.5, 0.3], cumulusShare: 0.3, cloudRh: 0.8, midAscentKh: [0.03, 0.2], highAscentKh: [0.05, 0.3], anvilHours: 3,
  // (Cuts as for a sky that share covered on average, broken cumulus letting much of the sun
  // through: 0.65/0.4/0.15 and 0.75/0.45/0.2 at first left the moist air's day-night range at 10 F.)
  heatingCloudCut: { low: 0.5, mid: 0.3, high: 0.1 }, coolingCloudCut: { low: 0.6, mid: 0.35, high: 0.15 },
  cycloneGainHpa: 3, cycloneFrontK100: [2, 6], cycloneSteeringShare: 0.8, cycloneFillHours: 18, cycloneSmoothingCells: 6,
  // The geography (the rise to the high ground, the lee trough, where dry, continental and
  // Gulf air come from) is laid out over geographyColumns cells from its western edge; the map
  // starts geographyOffset cells east of that edge. With 0 and null the map spans all of it.
  // East of the geography the plains go on flat.
  geographyColumns: 50, geographyOffset: 15,
  // Cells over which the pressure responds to low-level temperature contrasts, and how long
  // the day's heat stays in the air after sunset.
  thermalSmoothingCells: 8, residualHeatHours: 8,
  // Balanced winds of the map's own round low-level pressure patterns (the heating's and the lee trough's; since
  // 2026-12-10 not the fronts', cold domes' or frontal waves', see thermalBalance) fade below the low-level air's
  // deformation radius, balanceRadiusKm: a pattern
  // much narrower than it is held by ageostrophic flow (a sea-breeze-like circulation), not by a balanced wind
  // (geostrophic adjustment; Gill 1982, ch. 7). The winds come from the pressure filtered as (1 - Ld^2 del^2) p_bal = p;
  // the pressure itself is kept. 0: every pattern fully balanced (before 2026-12-08).
  // (2026-12-08: fully balanced, these patterns added 30-65 kt to the warm sector's 850 mb wind (90th percentile) on
  // top of the outer model's 40-60 kt and the night jet's 15-30: 850 mb jets of 80-120 kt and 0-1 km helicity of
  // 800-1,200 on ordinary nights, where real outbreak nights have 50-70 kt and 300-500.)
  balanceRadiusKm: 250,
  // The same for the contrasts between air masses that the wind has brought together (fronts):
  // their cold air is shallow (coldAirDepthM), and the pressure follows its edge more closely.
  airMassPressureSmoothingCells: 2,
  // Depth (m) of the near-ground air whose own temperature shows in the pressure (the rest of
  // the column is the outer model's).
  airMassPressureDepthM: 400,
  // Cold air behind a front is a wedge: it deepens away from the front (real frontal slopes 1:100-1:300), and the air
  // gets colder the farther behind the front it is. So colder air weighs over a deeper layer: airMassPressureDepthM
  // plus coldAirDepthPerK for each K it is colder than the layer the outer model holds, up to coldAirMaxDepthM. The
  // pressure then rises on into the cold air, the isobars kink at the front and the wind turns across it.
  // (2026-12-10: with one 400 m layer, fronts drawn over 3 seeds x 4 days had a median 1.7 m/s change in the wind along
  // them (6 kt at the 90th percentile) and no trough (0.01 hPa); real fronts have 10-20 kt and 1-4 hPa. 1,000 and 1,500
  // m layers gave 1.9 and 2.1 m/s: a deeper layer makes a bigger step across the front, which speeds the wind along it
  // on both sides alike. 400 m/K: 4.8 m/s, 9.7 at the 90th percentile; 700 no more (the cap). Regression suite against
  // the original engine: no regressions.) 0: the one layer.
  coldAirDepthPerK: 400, coldAirMaxDepthM: 3000,
  // Cold air is a wedge, not a slab (2026-10-19): it deepens with distance behind the edge of the
  // warmer air, at domeSlope (about 1:120, as real fronts slope), from domeMinM to domeMaxM. Its
  // coldness fades from full at the ground to none at its top, so 850 and 700 mb cool once it is
  // deep enough, the lid rides up over it, and its weight (half its depth times its deficit)
  // makes the pressure rise steadily behind a front, which then lies in a kinked trough. Air no
  // more than domeWarmK colder than its column holds counts as the warmer air. (Until then the
  // cold air weighed as if 400 m deep everywhere and 700 mb never felt it: fronts were a
  // pressure step under a flat slab capped by a 6-10 C inversion, with no wind shift.)
  // Where the wind squeezes the air masses together (deformation and convergence, D), mixing and
  // the circulations across a front too small for the grid hold it about frontWidthKm wide: a
  // diffusion of K = D L^2 on the air-mass temperature (2026-10-19; until then nothing did, and
  // fronts closed to a single 10-mile cell with 15-20 C across it at 850 mb).
  frontWidthKm: 25, frontDeformationS: 4e-4,
  // A dome's depth is also no more than its coldness allows (domeDeficitKPerM: the cold air's
  // coldness fades upward at about the rate a real cold air mass's does, so a colder dome is
  // deeper). 2026-10-23: until then a dome with no warmer air on the map was taken at domeMaxM
  // whatever its coldness, and every dome jumped to 4.5 km deep, or back, as the last warm cell
  // left or came onto the map: 6-10 hPa in an hour.
  domeSlope: 1 / 120, domeMinM: 300, domeMaxM: 4500, domeWarmK: 1.5, domeDeficitKPerM: 0.0035,
  // Air cooled by storms' rain (cold pools). (2026-11-07, Phase 2 step 4: until then it was 800 m deep
  // whatever its coldness, pushed as part of the air masses' push (0.4 x sqrt(g 1200 m dT / T), 4-5 m/s
  // at its edges against observed gust fronts' 5-15), and warmed back up at night on a set 8-hour
  // e-folding. A storm's pool left below 2 K within half an hour, and outflow boundaries lasted a median
  // half hour against observed 6-24 hours.) Now:
  //   depth   the depth a storm's pool of its coldness has (ColdPool.js coldPoolDepthForDeficitK,
  //           about 0.55 km at 1 K to 1.4 km at 7 K);
  //   spread  a density current of its own, Fr sqrt(g h dT / T) down the slope of its weight h dT
  //           (coldPoolFroude: Fr 0.7-1.1 observed and simulated, Benjamin 1968, Simpson and Britter
  //           1979, Bryan and Rotunno 2008), on top of the low-level wind it sits in, so it spreads
  //           slower against that wind than with it;
  //   warming the sun's heating through its own depth by day (a thin pool goes fast), nothing at night;
  //   mixing  see coldPoolMixingKm.
  coldPoolFroude: 0.9,
  // ...and how fast the wind over it mixes it out (the wind's run, km, for one e-folding, in neutral
  // air), held back by the pool's own stability: by Ric / (Ri + Ric), Ri = g h dT / (T U^2) its bulk
  // Richardson number and Ric = nightRichardson (stable stratification damps the turbulence that
  // entrains warm air into it; 2026-11-07). And the least deficit kept (K; fainter is mixed in with
  // its air mass). Its air: evaporating rain
  // cools it toward the wet bulb and adds the vapour (at most coldPoolEvaporationShare of the way),
  // and the air that came down in the downdraught arrives below saturation, warmed by its descent
  // faster than the rain could keep it saturated: at most coldPoolHumidity relative humidity
  // (outflow air is observed 2-6 F short of saturation). 2026-10-19: until then the pool's air
  // kept the ambient vapour, so every pool colder than the spread was saturated.
  coldPoolMixingKm: 300, coldPoolLeastK: 0.3, coldPoolEvaporationShare: 0.7, coldPoolHumidity: 0.85,
  // The mountains west of the map block the mean westerly below their crest: share of it
  // removed at 850 mb and below, fading to none at the crest.
  mountainBlocking: 0.8, crestPressureHpa: 700,
  reference700C: 5, reference500C: -10, reference250C: -48,
  // The hot, dry air off the plateau is well mixed from its base to near 500 mb, so where it
  // lies overhead the temperature falls off faster with height: 500 mb is this share of the
  // way from its ordinary temperature to the dry adiabat through 700 mb.
  emlLapseShare: 0.45,
  // Moisture offshore: the Gulf's air is gulfMixingRatio plus the outer model's moisture anomaly
  // near the ground there (its surfaceMoisture; 2026-10-16, in place of this layer's own scouring
  // by northerly wind at the map's southern edge and recovery over 2.5 days, which the outer
  // field now does over the whole country). After a front has dried the air over the Gulf, the
  // moisture coming back north is modest at first, and shallow (moistReturnShallowM) while it is
  // still near gulfScouredMixingRatio. The Gulf's air is at most gulfMixingRatio + gulfMoistMoreGkg
  // (1.5 gave warm sectors at 17.5 g/kg, a CAPE 90th of 4,100 and Moderate on 28% of days).
  // (2026-10-28, the outbreak climate: scoured to 12, not 8.5. The Gulf is never dried out, so the
  // moisture is back within a day of a front and no day goes without a moist warm sector.)
  gulfScouredMixingRatio: 12, gulfMoistMoreGkg: 0.5,
  // How strongly each level follows the outer model's tropospheric temperature. Cold air
  // masses are shallow and sharpest near the ground. Warm ones are not: the moist air under a
  // warm pattern comes off the sea and keeps close to the sea's temperature, and the warmth
  // shows above it instead, which is what strengthens the cap.
  // (250 mb: 0.3 to 0.7 on 2026-10-19, so the jet has the temperature gradient thermal wind
  // gives it, about 4-6 C across the map instead of 1-2; above the tropopause (tropopauseC) the
  // air stops cooling, which is what weakens the gradient at the jet's top over cold air.)
  temperatureShare: { 700: 1.0, 500: 0.9, 250: 0.7 }, tropopauseC: -58,
  // The low-level air masses come from the outer model's air near the ground (its surface
  // temperature, carried by its low-level flow over the whole country; 2026-10-16, in place of
  // 1.8 times its 250-750 mb temperature, which varies far too little to make a front). Warm
  // anomalies count at surfaceWarmShare: warm-sector air comes off the sea and keeps close to
  // the sea's temperature. (0.45 to 0.3 on 2026-10-16 with the cap: the warm sector reached 88-93 F
  // by afternoon and its CAPE ran at twice the real values.)
  surfaceWarmShare: 0.3,
  // Moisture: mixing ratio (g/kg) of the air entering at each side, and the altitude of the
  // top of the Gulf moist layer. (2026-10-16: continental air 0.55 to 0.45 of saturation, so the
  // dewpoint falls further behind fronts.)
  // How much faster than the outer model's mean (surfaceMoistureGradientGkgPer1000Km, 3) the
  // Gulf's air thins northward over the Plains (g/kg per 1000 km): about 5 in all, as from the
  // Texas coast to Nebraska in late spring (2026-10-19, in place of a share by the map's row).
  gulfNorthwardFallGkgPer1000Km: 2, gulfCoastSouthKm: 500,
  // (gulfMixingRatio 16 to 14.75 on 2026-10-20 with reference500C -9.5 to -11.5: the outer model's
  // moisture held the Gulf's air at its cap, 16.5, and afternoon dewpoints over moist air near 67 F;
  // with the steeper mid-levels this keeps MLCAPE about where it was. 14.5 gave 17% of days under a
  // Slight Risk and tornadoes on 58%; 15 gave Moderate on 44%.)
  // (moistLayerTopM 2100 to 1700 m on 2026-10-25: 1.3-1.4 km of moist air over the low plains, as under a lid,
  // against 1.7-1.8 km; a deep afternoon mixed layer then takes in dry air above it, where before it carried
  // the ground's moisture up through 850 mb at 17.5-17.9 C dewpoints; third review round.)
  // (14.75 to 16 on 2026-10-28, the outbreak climate: low cloud bases and strong instability in the warm sector.)
  gulfMixingRatio: 16, continentalMixingRatio: 7, continentalHumidity: 0.45, dryMixingRatio: 3.5, moistLayerTopM: 1700,
  // Boundary layer.
  // Peak heating of the air by the ground: moist, vegetated ground puts most of the sun's
  // energy into evaporation, dry ground into heating the air.
  heatingMoistWm2: 110, heatingDryWm2: 390, longwaveWm2PerK: 6, longwaveRefK: 303, drySkinExcessK: 15,
  // Night cooling of the air near the ground on a calm night (K, sunset to sunrise, moist air at
  // nightMoistShare of dry air's), shrinking with the low-level wind (to 0.62 at nightWindMs, at
  // least nightWindFloor of it), and the spread the wind keeps the air from saturation (K, from
  // calm to windy over nightSpreadWindMs). 2026-10-19: calm dry air about 14 K (25 F; 12 until cloud came in, which now holds part of the night's heat), calm moist
  // 10.5 K, a warm-sector night under a 15-20 m/s jet about 5 K (floor 0.25 to 0.4 the same day: windy
  // nights stayed at 80 F and more until dawn); until then 11-21 K whatever the wind.
  // (2026-10-21: moist share 0.75 to 0.85 and floor 0.4 to 0.6. The moist air's day-night range
  // was 6-13 F on four seeds, against 18-25 F on spring Plains nights, and warm-sector air stayed
  // 8-10 F above its dewpoint at dawn under the jet; a windy moist night now cools about 8.5 K.)
  // (nightCoolingHours 4 to 2.5 on 2026-10-21, with the later sunset: most of a night's cooling at
  // the ground comes in the first hours after sunset, and with 4 the surface parcel's inhibition was
  // still low at 9-11 pm, when 32% of tornadoes came; 24% with 2.5.)
  nightCoolingK: 14, nightCoolingHours: 2.5, nightMoistShare: 0.85, nightWindMs: 10, nightWindFloor: 0.6,
  // e-folding time (h, on a calm night) of the mixed layer's collapse after sunset: with it the evening dewpoint rise takes
  // the 1-2 hours it takes in real Plains evenings.
  duskCollapseHours: 0.75,
  nightSpreadK: [0.2, 2], nightSpreadWindMs: [3, 12],
  // By day the boundary layer is mixed, so it has one wind through its depth: the mean
  // balanced wind of the layer, less this share lost to friction at the ground. The wind at
  // the ground is surfaceWindShare of it, backed by surfaceBackingDeg. At sunset the layer is
  // cut off from the ground and its departure from balance swings freely: the night-time jet.
  // (2026-10-16: friction 0.3 to 0.4, turning 22 to 15 degrees by day and 38 to 25 at night,
  // with the lee trough at most 4 hPa instead of 7: helicity in the lowest km came down from a
  // median of 138 to 96, 90th 311 to 220; the night turning made the evening's jump.)
  // How much of it reaches the ground, and how far friction turns it toward low pressure, follow
  // the stability of the air near the ground (2026-10-19; until then a fixed 0.75 and 15 degrees
  // by day, 0.4 and 25 at night, so the surface wind was 0.4 of geostrophic and crossed the
  // isobars at 20-25 degrees everywhere in quiet weather). By day, from a shallow to a deep mixed
  // layer (surfaceMixedDepthM): surfaceWindShare and surfaceBackingDeg from their first values
  // to their second. At night, from a near-neutral night (a strong wind over a weak inversion) to
  // a decoupled one, by the bulk Richardson number of the lowest nightLayerM (half way at
  // nightRichardson): surfaceWindShareNight and surfaceBackingNightDeg from first to second.
  // 2026-10-20 (final tuning): friction 0.4 to 0.15, surface share 0.6-0.75 to 0.5-0.65 and turning
  // 25-15 to 40-30 degrees. A convective mixed layer carries about 0.8-0.9 of the balanced wind, and
  // the wind at the ground runs at about 0.5-0.7 of it, crossing it at 20-40 degrees over land. With
  // 0.4 the afternoon's 850 mb wind was about 17 kt and nearly the surface wind's, so 0-1 km
  // helicity over moist air was about 53 by day against 147 at night (the night's jet swinging from
  // that deficit), and 66% of the tornadoes came between 9 pm and 6 am. Now about 88 by day and
  // 130 at night, and 26% at night (tune audit, 8 seeds x 5 days).
  // 2026-10-21: friction 0.15 to 0.25, and the layer's wind crosses the isobars toward low pressure
  // by mixedLayerTurnDeg (the surface's turning is now counted from it, so the wind at the ground
  // keeps its direction). That departure from balance is what swings into the night-time jet
  // (Blackadar): with 0.15 and no turning it was 2-4 kt, the 850 mb wind barely rose after dark,
  // and 0-1 km helicity was lowest from 3 to 6 pm and never had its evening rise, so only 21 of
  // 102 tornadoes on four seeds came between 3 and 9 pm. Now the jet is back to balance by about
  // 8 pm and peaks near 1.3 times it around 1-3 am.
  mixedLayerFriction: 0.25, mixedLayerTurnDeg: 20, surfaceWindShare: [0.5, 0.65], surfaceBackingDeg: [30, 20], surfaceMixedDepthM: [300, 2500],
  surfaceWindShareNight: [0.3, 0.1], surfaceBackingNightDeg: [30, 50], nightLayerM: 150, nightRichardson: 0.25,
  // Depth (m) of the night's inversion the morning's mixed layer wears through before the day's
  // surface wind holds (0: at once at sunrise).
  morningTransitionM: 300,
  // Most of the mid-level wind a mixed layer 3 km deep brings down to the ground.
  momentumMixingShare: 0.7,
  // Hot, dry mixed air from the high terrain (elevated mixed layer, Carlson et al. 1983): the
  // afternoon mixed layer over the high ground, carried off it by the 700 mb wind over the
  // cooler Gulf air, where it is the cap. It is well mixed, so one potential temperature (its
  // source's) describes it; it cools by radiation at lidCoolingKPerDay on the way. Where it
  // forms (terrain), and how long the share of it at a place lasts once it stops being renewed.
  emlSourceTerrainM: 1150, emlLifetimeDays: 3, lidCoolingKPerDay: 1.5,
  // Its main source is beyond the map: the deep afternoon mixed layer over the higher, hotter
  // desert plateau to the west and south-west. Lid air entering across the map's western side
  // has that layer's potential temperature (K), changed by the outer model's warmth there that day.
  // (318 gave a cap that held for days over the best air: no severe weather on 18% of days. That
  // was with the lid covering at most 0.6-0.7 of the map; 316 to 315.5 on 2026-10-16 once the lid
  // air came in whole, and 317 gave quiet days on half the days.)
  lidSourceThetaK: 315.5,
  // Lid air across the southern side (2026-12-07): the air entering there at 700 mb left the high ground lidSourceSouthKm
  // to the south, where its trajectory, followed back along the 700 mb wind, crossed that latitude: lid air if that was
  // west of the plateau's edge (the geography's middle, eastShare 0.5, spread over lidEdgeShare either side), thinned by
  // its time on the way (emlLifetimeDays). Under a south wind that is the western half as before; under a south-west
  // wind the plume reaches across the whole southern side, as real elevated mixed layers spread over the warm sector
  // ahead of a trough. (Until then the western half of the southern side only, whatever the wind: on outbreak days the
  // warm sector under 40-60 kt south-west flow at 700 mb had no lid, a median MLCIN under 10 J/kg at 21Z and 40-50
  // storms at once.)
  lidSourceSouthKm: 500, lidEdgeShare: 0.1,
  airMassRelaxationDays: 2,
  // Convective adjustment (step): the margin (K) the low-level air may stand above 700 mb's potential
  // temperature, and how fast it mixes down past it.
  adjustMarginK: 0.5, adjustHours: 1,
  // Average turning of the wind toward low pressure through the low-level air mass (degrees):
  // the friction layer's flow across the isobars, which carries the air masses into troughs.
  airMassInflowDeg: 15,
  // Cold air is heavier and pushes under the warm air next to it like a density current. The
  // colder the air than the warmest air within reach, the faster it pushes, so the cold edge
  // catches up with itself and sharpens into a front, while a retreating edge spreads out.
  // Speed = factor x sqrt(g x depth x deficit / temperature).
  coldPushFactor: 0.4, coldAirDepthM: 1200, coldPushReachCells: 10,
  // Temperature gradient (K per 100 km) from which the push starts to its full strength: a
  // frontal contrast. (From 0.5-1.5 on 2026-10-15: the warm sector has gradients like that
  // everywhere, and the push they set off was most of the convergence away from the lines.)
  coldPushGradient: [2, 4],
  // Large-scale ascent and the cap. The outer model's ascent cools its 250-750 mb layer at the
  // rate it reports; the capping layer near 700 mb is far more stable, so the same lift cools it
  // capLiftRatio times as much ((dry adiabatic - cap lapse rate) / (dry adiabatic - mean lapse
  // rate), about (9.8 - 2) / (9.8 - 6.5)). The extra cooling stays with the air it was done to,
  // moves with the 700 mb wind and fades over capLiftHours; sinking air warms the cap the same way.
  capLiftRatio: 2.4, capLiftHours: 24,
  // The map's air takes the large-scale change a slide makes under it (see step).
  carryDeparture: true,
  // The share of the 1000-750 mb column's weight counted in the ground pressure (balancedPressureHpa).
  groundColumnShare: 1,
  // 850 and 700 mb mix where 700 mb would be cooler in potential temperature (see fill).
  convectiveAdjustment: true, moistAdjustmentK: [1, 5],
  // The share of the ground air's moisture at 850 mb above the day's mixed layer (and all night): the
  // moist layer thins toward its top. (0.85 to 0.75 on 2026-10-24: 850 mb dewpoints of 15-17.5 C over most
  // of the warm sector, where outbreak soundings usually have 12-14, and MLCAPE rising overnight to 4,500-
  // 5,300 J/kg; docs/METEOROLOGIST-REVIEW-2026-10-24.md.)
  moisture850Share: 0.75,
  // The share of the low-level wind the moisture near the ground moves with at night (see fill).
  nightMoistureWindShare: 0.7,
  // The capping inversion (2026-10-26): where the elevated mixed layer's air lies over the moist layer, potential
  // temperature jumps at the moist layer's top to the lid's (its 700 mb value), capInversionShare of the way, times the
  // share of lid air there; below it the air warms gently as before. The afternoon mixed layer grows by its heat through
  // that profile, so it stays under the inversion until its heating reaches the lid's warmth (the cap breaking), and 850 mb
  // reads the same profile. (Until then the air warmed in a straight line from the mixed air to 700 mb, the mixed layer grew
  // smoothly through 850 mb, and at 7 pm 56% of the warm sector had MLCIN weaker than -10 J/kg, median -4.7, against 17% and
  // -50 in 412 real Plains soundings of May 2015-2023, with 850 mb at 16.2 C against 18.1 and MLCAPE 2,008 against 1,370;
  // docs/METEOROLOGIST-REVIEW-2026-10-25-evening.md.) 0: the straight line.
  // (With it, 2026-10-26: emlLifetimeDays 2 to 3, real lids lasting days and travelling far; mesoCapLiftShare 0.25 to 0.15,
  // the night jet's lift having taken 1.8 K off the next afternoon's cap; reference500C -11.5 to -10, 500 mb in the warm
  // sector having run 1.3 C below the real median of -10.6. At 7 pm in the warm sector: MLCIN median -45 against a real -50,
  // 51% capped beyond -50 against 50%, 850 mb 18.0 C against 18.1; 40% uncapped against 17%, MLCAPE 2,235 against 1,370.
  // The user's choice of a softened lid (4 days, full at 0.6, 0.1 gave -54 and 37%, but cut chaseable days from 89% to 80% and
  // tornado days from 80.5% to 76.5% on 80 days; with these, 85% and 79%.)
  capInversionShare: 1,
  // A column caps fully once lidFullShare of its air aloft is lid air, and in proportion below that: the share is how much of
  // the plume reached it, and a thinned plume is still a warm layer aloft (2026-10-26: scaled with the share all the way, the
  // warm sector split into capped cells and uncapped ones where the lid was thin, 40% at MLCIN weaker than -10 against 17%).
  lidFullShare: 0.75,
  // The warmest the lid's air gets (K): the deepest afternoon mixed layers of the desert plateaus it comes from, about the
  // warmest 700 mb on record over the Plains in May; held to it wherever it comes from, the plateau beyond the map's west edge included (16.4 C, 320.6 K; the 99th percentile 14.6 C, 318.6 K, of 2,376 00Z
  // soundings 2015-2023). (2026-10-26: the map's own high ground kept warming it without end, to 19 C at 700 mb, and under
  // it a day reached 850 mb 34 C, 700 mb 17.5 C, MLCIN -500 and 112 F at 7 pm.)
  // Inside the afternoon mixed layer the vapour thins with height, the dry air mixed in at its top drying it from above:
  // at the top by mixedTopDryingShare of the difference from the dry air above. (2026-10-26: one mixing ratio through the
  // layer gave 850 mb dewpoints of 15.3 C at 7 pm in the warm sector against 13.0 C in 412 real May Plains soundings, with
  // the surface right at 19.1 against 19.0; the mixed-layer parcel, and MLCAPE, ran moist and high.)
  // (0.2 to 0.42 on 2026-11-16: with 0.2 the warm sector's 850 mb dewpoint at 7 pm had drifted to 14.8 C against the real
  // 13.0 and cloud bases to 1,268 m against 1,377, MLCAPE median 2,019 against 1,370; 0.35 gave 13.7 C, 0.5 12.2 C. Once the
  // sounding carried the layer's own vapour to its top, the excess counted in full.)
  mixedTopDryingShare: 0.42,
  midDryAllowanceGkg: 2, rh500Share: 0.55, midRh: 0.55, midRhPerGkg: 0.15, midRhRange: [0.05, 0.97], emlMidDrying: 0.3,
  emlBaseMslM: 1200, capBlendM: 200, jetNoseM: 500,
  lidMaxThetaK: 319.5,
  // The lift the outer model cannot see works on the cap the same way: warm air carried up over
  // cooler air and the low-level jet's air piling up where it ends (AtmosphereWorld's
  // isentropicLiftMs and jetConvergenceLiftMs, m/s, up to mesoLiftMaxMs) cool the capping layer
  // as lifting any stable layer does (by capLapseGapKPerM, the dry adiabat less the cap's lapse
  // rate, per metre), mesoCapLiftShare of it. (2026-10-23: until then only the outer model's
  // ascent wore the cap down, and under a 50-60 kt low-level jet at night the elevated parcels
  // still faced 170-350 J/kg against the 50-65 their lift brings: no storms started at night.)
  mesoCapLiftShare: 0.15, mesoLiftMaxMs: 0.1, capLapseGapKPerM: 0.0078,
  // The moist layer's top (m above sea level) moves with the low-level air. Large-scale ascent
  // raises it and sinking lowers it (at the rate the outer model's cooling implies: about
  // ascentCoolingPerMetre K per m of lift in the mid troposphere); it settles back toward
  // moistLayerTopM over moistTopDays. Gulf air coming back soon after a front has scoured the
  // Gulf arrives only moistReturnShallowM deep.
  ascentCoolingPerMetre: 0.0033, moistTopDays: 2, moistReturnShallowM: 1300,
  // Height (m above sea level) of the mid-level ascent the outer model gives: 500 mb in the standard atmosphere.
  ascentMidLevelMslM: 5600,
  // Ground wetted by storms' rain heats the air less and gives it moisture instead, until the
  // sun has dried it (wetGroundDryingDays of sunshine): wetGroundHeatingCut of the heating goes
  // into evaporation, adding up to wetGroundMoisteningGkgH g/kg an hour at full sun.
  wetGroundDryingDays: 1.5, wetGroundHeatingCut: 0.6, wetGroundMoisteningGkgH: 0.15,
  // How fast (hours) the moist layer itself is lost where the mixed layer has grown well past it:
  // its moisture is carried off by the stronger winds aloft. The air at the ground takes the
  // mixed-down moisture at once (the dryline's eastward surge by day); the layer goes more slowly,
  // so that after sunset, when the ground air is cut off from the mixing, what is left of it shows
  // at the ground again and the dryline falls back west.
  moistureErosionHours: 1,
  // Air entering across the western side has come down off the high ground, as the lid air has,
  // and is dry (2026-10-16; it took the moisture of its place in the geography, mostly the Gulf's,
  // and the dryline had no dry air behind it: it sat furthest east at dawn and furthest west at
  // noon; now it is furthest west around noon, east into the evening and back west overnight).
  westInflowDry: 1,
  // Entrainment (mixed-layer models; CLASS): the growing mixed layer draws down warmer air from
  // above it, adding this share of the surface heating to its own warming.
  entrainmentRatio: 0.2,
  // Ratio of the large-scale clock to the daily cycle (a tempo above 1 brings systems more often).
  tempo: 1,
  // Soundings and the indices built on them for every cell, every step. Costly; switch off
  // when only the fields are needed.
  diagnostics: true,
  stepSeconds: 1800,
  // Map edges: how far beyond the edge (cells) air entering keeps the edge's departure from the
  // outer model (see advect).
  edgeMemoryCells: 6,
  // The ground's departure from the slope (terrainAt) at each cell (m, rows from the north; 2026-11-18): the world
  // map's own hills and the divide (js/worldmap/engineGround.js), so the weather is made over the ground players see.
  // Null: the slope alone. Given by AtmosphereWorld for the game map; the hills stay with the map if it moves along the
  // geography (roaming, off by default).
  groundReliefM: null
});

// Temperature (K) at p1 (hPa) of saturated air lifted (or lowered) from tempK at p0 along the moist
// adiabat, in steps of 5 hPa.
function moistAdiabatTo(tempK, p0, p1) {
  const rd = 287.04, cp = 1005.7, lv = 2.501e6, eps = 0.622, steps = Math.max(1, Math.round(Math.abs(p1 - p0) / 5)), dp = (p1 - p0) / steps;
  let t = tempK, p = p0;
  for (let i = 0; i < steps; i++) {
    const es = 6.112 * Math.exp(17.67 * (t - 273.15) / (t - 29.65)), rs = eps * es / (p - es);
    t += dp * (rd * t + lv * rs) / (p * (cp + lv * lv * rs * eps / (rd * t * t))); p += dp;
  }
  return t;
}

export class RegionalAtmosphere {
  // model: a spun-up QuasiGeostrophicModel. The map sits in the middle of its domain (the
  // weather is statistically the same everywhere in it).
  constructor(model, { startHourUtc = 12, ...options } = {}) {
    const p = this.params = { ...REGIONAL_DEFAULTS, ...options };
    this.model = model;
    this.hourUtc = startHourUtc;
    this.nx = p.columns; this.ny = p.rows; this.dx = p.cellKm * 1000;
    const centreY = model.lengthY / 2;
    this.origin = { x: model.lengthX / 2 - this.nx * this.dx / 2, y: centreY - this.ny * this.dx / 2 };
    this.world = new Atmosphere(this.nx, this.ny);
    const n = this.nx * this.ny;
    // Carried by the wind: low-level air-mass potential temperature (K), moist-layer mixing
    // ratio (g/kg) and the share of elevated mixed-layer air at 700 mb.
    this.theta = new Float64Array(n); this.moisture = new Float64Array(n); this.eml = new Float64Array(n);
    // Boundary layer: heat put in since sunrise (K m), evening temperature, departure of the
    // low-level wind from balance (m/s).
    this.heat = new Float64Array(n); this.eveningTheta = new Float64Array(n); this.mixedDepth = new Float64Array(n);
    this.nightShape = new Float64Array(n).fill(NaN);   // the share of a night's cooling let through so far (see nightDrop)
    this.deckTop = new Float64Array(n); this.deckLcl = new Float64Array(n);   // the night stratus deck's top and base (m above the ground; see stratusDeckM)
    this.nightTheta = new Float64Array(n);   // the night's surface potential temperature, which the sun must first make up (K)
    this.ageoU = new Float64Array(n); this.ageoV = new Float64Array(n); this.noseU = new Float64Array(n); this.noseV = new Float64Array(n); this.surfaceMixingRatio = new Float64Array(n);
    // Low-level pressure (hPa) and balanced wind (m/s) owed to the temperature of the air near
    // the ground; the day's heat left in the air after sunset.
    this.thermalHpa = new Float64Array(n); this.thermalU = new Float64Array(n); this.thermalV = new Float64Array(n);
    this.residualHeat = new Float64Array(n); this.mixedTheta = new Float64Array(n); this.eveningExcess = new Float64Array(n); this.eveningDepth = new Float64Array(n);
    this.coldPushU = new Float64Array(n); this.coldPushV = new Float64Array(n);   // m/s, east and north
    this.domeU = new Float64Array(n); this.domeV = new Float64Array(n);   // the part of the balanced wind owed to the weight of deep cold air (m/s)
    this.cyclone = new Float64Array(n);
    this.cloudLow = new Float64Array(n); this.cloudMid = new Float64Array(n); this.cloudHigh = new Float64Array(n);   // share of the sky (0-1)
    this.anvil = new Float64Array(n);   // storms' anvil cirrus (0-1), carried by the 250 mb wind   // pressure fall from cyclone development on the fronts (Pa, negative)
    this.domeDepth = new Float64Array(n); this.domeDeficit = new Float64Array(n); this.domeTopM = new Float64Array(n);   // cold air's depth (m) and how much colder than its column it is at the ground (K)
    this.coldPool = new Float64Array(n);   // how much colder than its air mass the air at the ground is (K)
    this.capLift = new Float64Array(n);    // extra cooling of the capping layer by large-scale ascent (K; warming negative)
    // Potential temperature of the elevated mixed layer (K), wherever its air is.
    this.lidTheta = new Float64Array(n).fill((p.reference700C + 6.5 + 273.15) * (1000 / 700) ** KAPPA);
    this.moistTop = new Float64Array(n).fill(p.moistLayerTopM);   // top of the moist layer (m above sea level)
    this.wetGround = new Float64Array(n);  // how wet storms' rain has left the ground (0-1)
    this.gulfSupply = p.gulfMixingRatio;   // mixing ratio of the air offshore now (g/kg)
    this.previousMid = null;
    // The region may slide east (+) or west along the outer model (m/s); see RegionSteering.
    this.slideMs = 0;
    // ...and north (+) or south (slideNorthMs). Only the weather overhead changes with it, not
    // the map's climate: the mean north-south fall of temperature and the 500 mb height reference
    // are taken about the map's own place (homeY is where it started).
    this.slideNorthMs = 0; this.homeY = this.origin.y;
    // A forecast run's timing error (ensemblePerturbation.js): its weather systems travel this
    // much faster (+) than the model has them (m/s), and how far ahead that has put them (m).
    // Always zero in the live world.
    this.timingErrorMs = 0; this.timingLeadM = 0;
    // Where the map sits along the geography now (cells east of its western edge), where it is
    // heading, and how fast it may move (cells per hour). See RegionSteering.
    this.geographyOffset = p.geographyOffset; this.geographyTarget = p.geographyOffset; this.geographyRate = 0; this.geographyVersion = 0;
    // Reference: the outer model's tropospheric temperature at the map centre, time-mean.
    this.referenceLayerK = model.params.f0 * model.meanThickness(centreY) / (RD * Math.log(3));
    this.world.forEachCell((cell, x, y) => {
      cell.terrain.elevationM = this.groundAt(x, y);
      const k = y * this.nx + x, outer = this.outerAt(x, y);
      this.theta[k] = this.airMassTheta(outer, cell.terrain.elevationM);
      this.moisture[k] = this.inflowMoisture(x, y);
      this.eml[k] = ramp(cell.terrain.elevationM, p.emlSourceTerrainM - 300, p.emlSourceTerrainM);
      this.eveningTheta[k] = this.theta[k];
    });
    this.fill(0);
  }

  // Position (m) of a cell centre in the channel; rows count southward from the north edge.
  position(x, y) { return { x: this.origin.x + (x + 0.5) * this.dx, y: this.origin.y + (this.ny - 0.5 - y) * this.dx }; }
  outerAt(x, y) { const at = this.position(x, y); return this.outer(at.x, at.y); }

  // Outer-model fields at a point (bilinear in the channel grid; the weather repeats north-south,
  // so rows wrap).
  outer(xm, ym) {
    const m = this.model, gx = xm / m.d, gy = ym / m.d - 0.5, shift = this.origin.y - (this.homeY ?? this.origin.y);
    const i0 = Math.floor(gx), j0 = Math.floor(gy), tx = gx - i0, ty = gy - j0;
    const out = { upperU: 0, upperV: 0, lowerU: 0, lowerV: 0, bottomDU: 0, bottomDV: 0, middleDU: 0, middleDV: 0, layerK: 0, lowPsi: 0, midPsi: 0, ascentKh: 0, surfaceK: 0, surfaceQ: 0, moistureGkg: 0, north: ym - m.lengthY / 2 - shift };
    for (const [di, dj, w] of [[0, 0, (1 - tx) * (1 - ty)], [1, 0, tx * (1 - ty)], [0, 1, (1 - tx) * ty], [1, 1, tx * ty]]) {
      const f = m.fieldsAt(((i0 + di) % m.nx + m.nx) % m.nx, j0 + dj);
      // (The west winds without their mean: the mean is the map's own; see below.)
      out.upperU += w * (f.upperWind.u - f.upperMeanU); out.upperV += w * f.upperWind.v; out.lowerU += w * (f.lowerWind.u - f.lowerMeanU); out.lowerV += w * f.lowerWind.v;
      // (three layers: how the bottom (850 mb) and middle (600 mb) layers' winds differ from the lower troposphere's mass-
      // weighted wind, which is the two-layer model's lower layer; zero with two layers)
      if (f.bottomWind) { out.bottomDU += w * (f.bottomWind.u - f.lowerWind.u); out.bottomDV += w * (f.bottomWind.v - f.lowerWind.v); out.middleDU += w * (f.middleWind.u - f.lowerWind.u); out.middleDV += w * (f.middleWind.v - f.lowerWind.v); }
      out.layerK += w * f.layerTemperatureK; out.lowPsi += w * f.lowerDisturbanceStreamfunction; out.midPsi += w * f.midStreamfunction; out.ascentKh += w * (f.ascentCoolingKh ?? 0); out.surfaceK += w * (f.surfaceThetaK ?? 0); out.surfaceQ += w * (f.surfaceMoistureGkg ?? 0); out.moistureGkg += w * (f.moistureGkg ?? 0);
    }
    // The mean state's fall of temperature and height northward is taken about the map's own
    // place, not the slide's (the map keeps its climate). Its west winds are where the map has
    // slid to: under the jet's core at home, and slacker on its flanks, so a day slid off the jet
    // has the weaker flow and shear of the flank, and one under a cut-off low the slack flow round
    // it. (2026-10-23: the winds were also taken at home until then, and every day had the core's
    // strong shear.) The ground-level pressure slope follows the same winds (meanGroundPsi, about
    // the map's middle).
    const q = m.params, home = ym - shift, [upperMean, lowerMean] = m.meanWinds(ym);
    out.layerK += q.f0 * (m.meanThickness(home) - m.meanThickness(ym)) / (RD * Math.log(3));
    out.layerMeanK = q.f0 * m.meanThickness(home) / (RD * Math.log(3));   // the mean state's at the map's own place
    out.midPsi += m.meanMidStreamfunction(home) - m.meanMidStreamfunction(ym);
    out.upperMeanU = upperMean; out.lowerMeanU = lowerMean; out.upperU += upperMean; out.lowerU += lowerMean;
    const ground = y => { const [s1, s2] = m.meanStreamfunction(y); return s2 - 0.5 * (s1 - s2); };
    out.meanGroundPsi = ground(ym) - ground(ym - out.north);
    return out;
  }

  // Balanced wind (m/s) at a pressure level. The mean flow is linear in pressure through the
  // two layers, less the part the mountains block below their crest. The weather systems are
  // linear in pressure between the layers; below the lower layer's level (750 mb) they keep
  // that layer's wind: the lower layer is the whole lower troposphere, and carrying its
  // systems further down along the shear would weaken them toward the ground, where real
  // lows and their winds are strongest.
  //
  // With the three-layer model (docs/THREE-LAYER-DESIGN.md) the lower troposphere has two layers, about 850 and 600 mb,
  // whose mass-weighted mean is the lower layer above. Their differences from it are added on top: all of the bottom
  // layer's at 850 mb and below, the middle layer's at 600 mb, each straight in pressure in between and fading to none at
  // 250 mb. With the second mode at rest the differences are zero and the winds are the two-layer model's to the bit.
  windAt(outer, pressure) {
    const s = (750 - pressure) / 500, between = Math.max(0, s), p = this.params;
    const mean = (outer.lowerMeanU + s * (outer.upperMeanU - outer.lowerMeanU)) * (1 - p.mountainBlocking * ramp(pressure, p.crestPressureHpa, 850));
    const lowerU = outer.lowerU - outer.lowerMeanU, upperU = outer.upperU - outer.upperMeanU;
    const wind = { u: mean + lowerU + between * (upperU - lowerU), v: outer.lowerV + between * (outer.upperV - outer.lowerV) };
    if (outer.bottomDU || outer.bottomDV || outer.middleDU || outer.middleDV) {
      const b = pressure >= 850 ? 1 : pressure >= 600 ? (pressure - 600) / 250 : 0, m = pressure >= 850 ? 0 : pressure >= 600 ? 1 - b : Math.max(0, (pressure - 250) / 350);
      wind.u += b * outer.bottomDU + m * outer.middleDU; wind.v += b * outer.bottomDV + m * outer.middleDV;
    }
    return wind;
  }

  // Pressure pattern near the ground (hPa about the mean): the lower layer's systems, plus the
  // north-south slope that balances what is left of the mean wind at the ground (the mean state's
  // streamfunction carried down to the ground along the shear, about the map's middle; see outer).
  // The lower layer's pressure is that of about 750 mb; the air between there and the ground weighs
  // less where the layer is warmer than usual and more where colder (hydrostatic: about 1 hPa per K
  // over the 1000-750 mb column), so a high in warm air is weaker at the ground and one in cold air
  // stronger. (2026-10-23: the 750 mb pressure was taken to the ground as it was, and highs of
  // 1037-1043 hPa sat over 85-90 F air; on seed 31 the layer was 4.4 K warm under a +22 hPa high.)
  // Only the pressure: the winds keep the lower layer's (see windAt). Only the layer's departure from the mean state at
  // its own latitude: the mean state's fall of temperature northward is already in the ground's mean slope
  // (meanGroundPsi, the mean streamfunction carried down along the thermal wind). (2026-12-10: the whole layer warmth
  // about the map's middle was taken, so its mean northward fall was counted twice: a false 12 hPa slope down to the
  // south across the map, every day, which the lows near the fronts could not show through; on seed 2 at 20Z the
  // pressure fell to the map's south edge where the fronts met in the north.)
  balancedPressureHpa(outer) {
    const columnHpa = -this.params.groundColumnShare * 1013 * Math.log(1013 / 750) * (outer.layerK - (outer.layerMeanK ?? this.referenceLayerK)) / 285;
    return RHO_AIR * this.model.params.f0 * (outer.lowPsi + outer.meanGroundPsi * (1 - this.params.mountainBlocking)) / 100 + columnHpa;
  }

  // How far up the slope a place is (0 on the low plains, 1 at the western edge).
  plateau(terrain) { return ramp(terrain, this.params.terrainEastM, this.params.terrainWestM); }
  airMassTheta(outer, terrain) {
    const p = this.params, q = this.model.params;
    // The ground-level air about the middle of the map: its own anomaly and the mean fall northward.
    const anomaly = outer.surfaceK - (q.surfaceGradientKPer1000Km ?? 0) * outer.north / 1e6;
    return p.airMassThetaK + (anomaly > 0 ? p.surfaceWarmShare : 1) * anomaly + p.plateauWarmthK * this.plateau(terrain);
  }

  // Lee trough: westerly flow descending the high ground lowers the pressure along its foot,
  // most when the mid-level flow crosses it squarely. Returns the pressure change (hPa) and the
  // southerly balanced wind (m/s) it adds near the ground east of the trough axis
  // (v = dp/dx / (rho f)); the trough is shallow and is gone by 700 mb.
  // The lee trough over the map (hPa) and the balanced wind it adds near the ground (m/s, east
  // and north), worked out from its pressure as the other pressure patterns are.
  // The part of a map pressure field (any units) that holds a balanced wind: (1 - Ld^2 del^2) out = field with
  // no flow through the edges, solved exactly in cosine modes (balanceRadiusKm; the field itself when 0).
  balancedShare(field) {
    const { nx, ny, dx } = this, radius = this.params.balanceRadiusKm * 1000;
    if (!(radius > 0)) return field;
    const cosines = this.cosineModes ??= { x: cosineBasis(nx), y: cosineBasis(ny) }, { x: cx, y: cy } = cosines, a = (radius / dx) ** 2;
    const modes = new Float64Array(nx * ny), row = new Float64Array(nx * ny);
    for (let y = 0; y < ny; y++) for (let i = 0; i < nx; i++) { let sum = 0; for (let x = 0; x < nx; x++) sum += cx[i * nx + x] * field[y * nx + x]; row[y * nx + i] = sum; }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      let sum = 0; for (let y = 0; y < ny; y++) sum += cy[j * ny + y] * row[y * nx + i];
      modes[j * nx + i] = sum / (1 + a * ((2 - 2 * Math.cos(Math.PI * i / nx)) + (2 - 2 * Math.cos(Math.PI * j / ny))));
    }
    const back = new Float64Array(nx * ny), out = new Float64Array(nx * ny);
    for (let y = 0; y < ny; y++) for (let i = 0; i < nx; i++) { let sum = 0; for (let j = 0; j < ny; j++) sum += cy[j * ny + y] * modes[j * nx + i]; back[y * nx + i] = sum; }
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { let sum = 0; for (let i = 0; i < nx; i++) sum += cx[i * nx + x] * back[y * nx + i]; out[y * nx + x] = sum; }
    return out;
  }

  leeTroughField(outers) {
    const { nx, ny, dx } = this, f0 = this.model.params.f0, n = nx * ny;
    const pressure = this.leeHpa ??= new Float64Array(n), u = this.leeU ??= new Float64Array(n), v = this.leeV ??= new Float64Array(n);
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) pressure[y * nx + x] = this.leeTrough(x, outers[y * nx + x]).pressureHpa;
    const held = this.balancedShare(pressure);
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const k = y * nx + x, e = Math.min(nx - 1, x + 1), w = Math.max(0, x - 1), north = Math.max(0, y - 1), south = Math.min(ny - 1, y + 1);
      const eastward = (held[y * nx + e] - held[y * nx + w]) * 100 / ((e - w) * dx), northward = (held[north * nx + x] - held[south * nx + x]) * 100 / ((south - north) * dx);
      u[k] = -northward / (RHO_AIR * f0); v[k] = eastward / (RHO_AIR * f0);
    }
  }

  leeTrough(x, outer) {
    const p = this.params, width = p.leeTroughWidthKm * 1000;
    // The trough deepens with the flow across the high ground and levels off as it strengthens
    // (it was linear up to 2.5 times leeTroughFlowHpa, which gave lee troughs of up to 17 hPa
    // and a balanced southerly of over 40 kt beside them; real ones are a few hPa).
    const cross = Math.tanh(Math.max(0, this.windAt(outer, 700).u) / p.leeFlowMs);
    // The cyclogenesis is the lee trough's own low forming; where the outer model already has its low
    // overhead (its disturbance pressure leeCycloneOuterLowHpa below normal) that low is the cyclone,
    // and the gain fades so it is not counted twice. (2026-10-20: near a 986 hPa low the two together
    // gave 75-90 kt at 850 mb over the western high ground; 733 cell-hours over 70 kt on seed 4096.)
    const outerLowHpa = -RHO_AIR * this.model.params.f0 * (outer.lowPsi ?? 0) / 100;
    const gain = p.leeCycloneGain * (1 - ramp(outerLowHpa, p.leeCycloneOuterLowHpa[0], p.leeCycloneOuterLowHpa[1]));
    const depthHpa = p.leeTroughFlowHpa * cross * (1 + gain * clamp((outer.ascentKh ?? 0) / p.leeCycloneAscentKh, 0, 1));
    const distance = (x + this.geographyOffset - p.leeTroughColumn * ((p.geographyColumns ?? this.nx) - 1)) * this.dx, shape = Math.exp(-((distance / width) ** 2));
    return { pressureHpa: -depthHpa * shape, wind: depthHpa * 100 * shape * 2 * distance / (width * width) / (1.2 * this.model.params.f0) };
  }

  // Depth (m above ground) of the air that is already well mixed. It belongs to the air, not
  // the place: moist air is mixed through most of the moist layer, dry air through a layer
  // that is deep over the high ground (yesterday's mixed layer, the source of the cap).
  airMassDepth(terrain, k) {
    const p = this.params, moistLayer = clamp((this.moistTop?.[k] ?? p.moistLayerTopM) - terrain, 50, 3000);
    const moistShare = ramp(this.moisture[k], p.dryMixingRatio + 1, p.gulfMixingRatio - 3);
    return clamp(0.8 * moistLayer + (1 - moistShare) * (2800 - 0.8 * moistLayer) * this.plateau(terrain), 300, 3200);
  }

  // Mixing across fronts (see frontWidthKm), on the air-mass temperature with the high ground's
  // standing warmth taken out, in as many sub-steps as keep it stable.
  frontalMixing(windOf, dt) {
    const { nx, ny, dx } = this, p = this.params, n = nx * ny, L2 = (p.frontWidthKm * 1000) ** 2;
    const u = new Float64Array(n), v = new Float64Array(n), K = new Float64Array(n), terrainShare = new Float64Array(n);
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const w = windOf(x, y), k = y * nx + x; u[k] = w.u; v[k] = w.v; terrainShare[k] = p.plateauWarmthK * this.plateau(this.world.cells[y][x].terrain.elevationM); }
    let most = 0;
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const k = y * nx + x, e = y * nx + Math.min(nx - 1, x + 1), w = y * nx + Math.max(0, x - 1), no = Math.max(0, y - 1) * nx + x, so = Math.min(ny - 1, y + 1) * nx + x;
      const sx = (Math.min(nx - 1, x + 1) - Math.max(0, x - 1)) * dx, sy = (Math.min(ny - 1, y + 1) - Math.max(0, y - 1)) * dx;
      const ux = (u[e] - u[w]) / sx, vx = (v[e] - v[w]) / sx, uy = (u[no] - u[so]) / sy, vy = (v[no] - v[so]) / sy;   // y northward
      // (At most frontDeformationS, the strongest that real fronts are squeezed by; more at this
      // grid is noise across a single cell.)
      const deformation = Math.min(p.frontDeformationS, Math.hypot(ux - vy, vx + uy) + Math.max(0, -(ux + vy)));
      K[k] = deformation * L2; most = Math.max(most, K[k]);
    }
    const steps = Math.max(1, Math.ceil(most * dt / (dx * dx) / 0.2)), h = dt / steps / (dx * dx), air = new Float64Array(n);
    for (let k = 0; k < n; k++) air[k] = this.theta[k] - terrainShare[k];
    for (let step = 0; step < steps; step++) {
      const next = new Float64Array(n);
      for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
        const k = y * nx + x; let change = 0;
        for (const j of [x > 0 ? k - 1 : -1, x < nx - 1 ? k + 1 : -1, y > 0 ? k - nx : -1, y < ny - 1 ? k + nx : -1]) if (j >= 0) change += 0.5 * (K[k] + K[j]) * (air[j] - air[k]);
        next[k] = air[k] + h * change;
      }
      air.set(next);
    }
    for (let k = 0; k < n; k++) this.theta[k] = air[k] + terrainShare[k];
  }

  // Cyclone development on the fronts (see cycloneGainHpa): moved by the steering wind, filled,
  // and deepened where ascent meets a baroclinic zone.
  cycloneDevelopment(outers, dt) {
    if (!(dt > 0)) return;
    const { nx, ny, dx } = this, p = this.params, n = nx * ny;
    this.advect(this.cyclone, (x, y) => { const w = this.windAt(outers[y * nx + x], 700); return { u: p.cycloneSteeringShare * w.u, v: p.cycloneSteeringShare * w.v }; }, () => 0, dt, () => false);
    const air = new Float64Array(n);
    this.world.forEachCell((cell, x, y) => { air[y * nx + x] = this.theta[y * nx + x] - p.plateauWarmthK * this.plateau(cell.terrain.elevationM); });
    const fill = Math.exp(-dt / (p.cycloneFillHours * 3600));
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const k = y * nx + x, e = y * nx + Math.min(nx - 1, x + 1), w = y * nx + Math.max(0, x - 1), no = Math.max(0, y - 1) * nx + x, so = Math.min(ny - 1, y + 1) * nx + x;
      const gradient = Math.hypot((air[e] - air[w]) / ((Math.min(nx - 1, x + 1) - Math.max(0, x - 1)) * dx), (air[no] - air[so]) / ((Math.min(ny - 1, y + 1) - Math.max(0, y - 1)) * dx)) * 1e5;
      const front = ramp(gradient, p.cycloneFrontK100[0], p.cycloneFrontK100[1]);
      this.cyclone[k] = this.cyclone[k] * fill - p.cycloneGainHpa * 100 * Math.max(0, outers[k].ascentKh ?? 0) * front * dt / 3600;
    }
  }

  // The column's own low-level potential temperature (what the outer model's layer holds, with
  // the high ground's standing warmth): air colder than this is a cold air mass.
  heldTheta(outer, terrain) { const p = this.params; return p.airMassThetaK + (outer.layerK - this.referenceLayerK) + p.plateauWarmthK * this.plateau(terrain); }

  // The cold air's depth from its distance behind the warmer air (see domeSlope). Distances by a
  // two-pass chamfer transform from the cells of warmer air; with no warmer air on the map the
  // cold air is as deep as its coldness allows.
  coldDome(outers) {
    const { nx, ny, dx } = this, p = this.params, n = nx * ny, far = 1e12, distance = new Float64Array(n);
    this.world.forEachCell((cell, x, y) => {
      const k = y * nx + x, deficit = Math.max(0, this.heldTheta(outers[k], cell.terrain.elevationM) - this.theta[k]);
      this.domeDeficit[k] = deficit; distance[k] = deficit <= p.domeWarmK ? 0 : far;
    });
    const diag = Math.SQRT2 * dx, relax = (k, j, step) => { if (distance[j] + step < distance[k]) distance[k] = distance[j] + step; };
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const k = y * nx + x; if (x > 0) relax(k, k - 1, dx); if (y > 0) { relax(k, k - nx, dx); if (x > 0) relax(k, k - nx - 1, diag); if (x < nx - 1) relax(k, k - nx + 1, diag); } }
    for (let y = ny - 1; y >= 0; y--) for (let x = nx - 1; x >= 0; x--) { const k = y * nx + x; if (x < nx - 1) relax(k, k + 1, dx); if (y < ny - 1) { relax(k, k + nx, dx); if (x < nx - 1) relax(k, k + nx + 1, diag); if (x > 0) relax(k, k + nx - 1, diag); } }
    // (No deeper than the 750 mb level: from there up the outer model's layer holds the temperature, and
    // the column below it is counted in the ground pressure already (balancedPressureHpa). 2026-10-24:
    // up to domeMaxM, 4.5 km, and air 15 K below a layer of normal warmth weighed as a 4.3 km dome, its
    // high 8-12 hPa too strong in the map's cool corners.)
    const below750 = 8434.5 * Math.log(1013 / 750);
    this.world.forEachCell((cell, x, y) => { const k = y * nx + x; this.domeTopM[k] = Math.max(p.domeMinM, Math.min(p.domeMaxM, below750 - cell.terrain.elevationM)); });
    for (let k = 0; k < n; k++) this.domeDepth[k] = this.domeDeficit[k] > p.domeWarmK ? clamp(Math.min(p.domeSlope * distance[k], this.domeDeficit[k] / p.domeDeficitKPerM), p.domeMinM, this.domeTopM[k]) : 0;
  }

  // Hydrostatic balance near the ground: a column of warm low-level air weighs less, so the
  // surface pressure under it is lower, and the balanced wind blows with that low pressure on
  // its left. Only temperature the outer model does not hold is counted, so nothing is counted
  // twice: the standing heat of the high ground and the heating of the day. The pressure
  // responds over the distance set by the depth of that air (its deformation radius, about
  // 200 km), not cell by cell.
  thermalBalance(outers) {
    const { nx, ny, dx } = this, p = this.params, n = nx * ny, f0 = this.model.params.f0;
    let pressure = new Float64Array(n), airMass = new Float64Array(n), deep = new Float64Array(n);
    this.world.forEachCell((cell, x, y) => {
      const k = y * nx + x, terrain = cell.terrain.elevationM;
      const column = p.plateauWarmthK * this.plateau(terrain) * Math.min(this.airMassDepth(terrain, k), Math.max(600, 3050 - terrain)) + Math.max(this.heat[k], this.residualHeat[k]);   // K m
      pressure[k] = -RHO_AIR * GRAVITY * column / this.theta[k];   // Pa
      // The low-level air masses (fronts) differ from the temperature the outer model's pressure
      // already holds (its 250-750 mb layer); the cold side is heavier, so the pressure rises
      // behind a front and the front lies in a trough.
      // Cold air weighs by its wedge (half its depth times its deficit; see coldDome), warmer air
      // by the shallow layer airMassPressureDepthM.
      const layerHeld = this.heldTheta(outers[k], terrain), departure = this.theta[k] - layerHeld;
      // The shallow part follows the front closely; the weight of a deep dome beyond it adjusts
      // over that depth's deformation radius (about 200 km), as the heating's does.
      const weighs = departure < 0 ? Math.min(p.coldAirMaxDepthM, p.airMassPressureDepthM + p.coldAirDepthPerK * -departure) : p.airMassPressureDepthM;
      airMass[k] = -RHO_AIR * GRAVITY * weighs * departure / this.theta[k];
      if (departure < 0 && this.domeDepth[k] > 0) deep[k] = -RHO_AIR * GRAVITY * Math.max(0, 0.5 * this.domeDepth[k] - weighs) * departure / this.theta[k];
    });
    const smooth = (field, r) => {
      for (let pass = 0; pass < 2 && r > 0; pass++) {
        const out = new Float64Array(n);
        for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
          let sum = 0, count = 0;
          for (let yy = Math.max(0, y - r); yy <= Math.min(ny - 1, y + r); yy++) for (let xx = Math.max(0, x - r); xx <= Math.min(nx - 1, x + r); xx++) { sum += field[yy * nx + xx]; count++; }
          out[y * nx + x] = sum / count;
        }
        field = out;
      }
      return field;
    };
    pressure = smooth(pressure, p.thermalSmoothingCells);
    airMass = smooth(airMass, p.airMassPressureSmoothingCells);
    deep = smooth(deep, p.thermalSmoothingCells);
    const cyclone = smooth(this.cyclone, p.cycloneSmoothingCells);
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const k = y * nx + x, e = Math.min(nx - 1, x + 1), w = Math.max(0, x - 1), north = Math.max(0, y - 1), south = Math.min(ny - 1, y + 1);
      this.domeU[k] = -(deep[north * nx + x] - deep[south * nx + x]) / ((south - north) * dx) / (RHO_AIR * f0); this.domeV[k] = (deep[y * nx + e] - deep[y * nx + w]) / ((e - w) * dx) / (RHO_AIR * f0);
    }
    // Only the heating's pressure is taken through balancedShare (a heat low is a round patch, held by its own
    // circulation below the deformation radius). A front's, a cold dome's and a frontal wave's are long along their
    // length: across them the wind along the line stays balanced however narrow they are (semi-geostrophy; Hoskins &
    // Bretherton 1972). (2026-12-09: with them through it too, 3 seeds x 4 days, the wind's change along drawn fronts
    // fell from a median 5.4-7.3 kt to 3.4-4.6, and fronts with a 10 kt+ shift from 13-32% to 0-3%.)
    const held = Float64Array.from(this.balancedShare(pressure));
    for (let k = 0; k < n; k++) { const long = airMass[k] + deep[k] + cyclone[k]; pressure[k] += long; held[k] += long; }
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const k = y * nx + x, e = Math.min(nx - 1, x + 1), w = Math.max(0, x - 1), north = Math.max(0, y - 1), south = Math.min(ny - 1, y + 1);
      const eastward = (held[y * nx + e] - held[y * nx + w]) / ((e - w) * dx), northward = (held[north * nx + x] - held[south * nx + x]) / ((south - north) * dx);
      this.thermalHpa[k] = pressure[k] / 100; this.thermalU[k] = -northward / (RHO_AIR * f0); this.thermalV[k] = eastward / (RHO_AIR * f0);
    }
  }

  // A storm's anvil: cirrus within radiusKm of (xKm, yKm), as thick as share (0-1) at its middle.
  addAnvil(xKm, yKm, radiusKm, share) {
    const cellKm = this.dx / 1000, cx = xKm / cellKm - 0.5, cy = yKm / cellKm - 0.5, reach = Math.ceil(radiusKm / cellKm);
    for (let y = Math.max(0, Math.floor(cy - reach)); y <= Math.min(this.ny - 1, Math.ceil(cy + reach)); y++) for (let x = Math.max(0, Math.floor(cx - reach)); x <= Math.min(this.nx - 1, Math.ceil(cx + reach)); x++) {
      const d = Math.hypot(x - cx, y - cy) * cellKm; if (d > radiusKm) continue;
      const k = y * this.nx + x; this.anvil[k] = Math.max(this.anvil[k], share * (1 - 0.5 * d / radiusKm));
    }
  }

  // A storm's rain-cooled air: at least deficitK colder at (xKm, yKm), fading over radiusKm.
  // From then on it is the atmosphere's own: it is carried by the wind, spreads under the
  // warmer air around it like any cold air here, and warms back up over some hours.
  addColdPool(xKm, yKm, radiusKm, deficitK) {
    const cellKm = this.dx / 1000, cx = xKm / cellKm - 0.5, cy = yKm / cellKm - 0.5, reach = Math.ceil(2 * radiusKm / cellKm);
    for (let y = Math.max(0, Math.floor(cy - reach)); y <= Math.min(this.ny - 1, Math.ceil(cy + reach)); y++) for (let x = Math.max(0, Math.floor(cx - reach)); x <= Math.min(this.nx - 1, Math.ceil(cx + reach)); x++) {
      const value = deficitK * Math.exp(-((Math.hypot(x - cx, y - cy) * cellKm / radiusKm) ** 2)), k = y * this.nx + x;
      if (value > this.coldPool[k]) this.coldPool[k] = value;
      // Where the rain-cooled air is, the rain has wetted the ground.
      this.wetGround[k] = Math.max(this.wetGround[k], clamp(value / 8, 0, 1));
    }
  }

  // Flow of cold air toward the warmer air beside it (see coldPushFactor). Works on the
  // air-mass temperature with the standing warmth of the high ground taken out, so the slope
  // of the terrain is not mistaken for a front. Storms' rain-cooled air spreads as a density
  // current of its own (coldPoolSpread), added to it.
  coldPush() {
    const { nx, ny, dx } = this, p = this.params, n = nx * ny, reach = p.coldPushReachCells;
    const air = new Float64Array(n);
    this.world.forEachCell((cell, x, y) => { air[y * nx + x] = this.theta[y * nx + x] - p.plateauWarmthK * this.plateau(cell.terrain.elevationM); });
    // Warmest air within reach, in two sweeps (rows, then columns).
    const rowMax = new Float64Array(n), warmest = new Float64Array(n);
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { let m = -Infinity; for (let xx = Math.max(0, x - reach); xx <= Math.min(nx - 1, x + reach); xx++) m = Math.max(m, air[y * nx + xx]); rowMax[y * nx + x] = m; }
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { let m = -Infinity; for (let yy = Math.max(0, y - reach); yy <= Math.min(ny - 1, y + reach); yy++) m = Math.max(m, rowMax[yy * nx + x]); warmest[y * nx + x] = m; }
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const k = y * nx + x, e = Math.min(nx - 1, x + 1), w = Math.max(0, x - 1), north = Math.max(0, y - 1), south = Math.min(ny - 1, y + 1);
      const gx = (air[y * nx + e] - air[y * nx + w]) / ((e - w) * dx), gy = (air[north * nx + x] - air[south * nx + x]) / ((south - north) * dx), size = Math.hypot(gx, gy);
      // No push where the air is the same all around (deep inside an air mass).
      const speed = p.coldPushFactor * Math.sqrt(GRAVITY * p.coldAirDepthM * Math.max(0, warmest[k] - air[k]) / this.theta[k]) * ramp(size * 1e5, p.coldPushGradient[0], p.coldPushGradient[1]);
      this.coldPushU[k] = size > 0 ? speed * gx / size : 0; this.coldPushV[k] = size > 0 ? speed * gy / size : 0;
    }
    this.coldPoolSpread();
  }

  // Depth (m) of the rain-cooled air in a cell: the depth a storm's pool of its coldness has.
  coldPoolDepthAt(k) { return coldPoolDepthForDeficitK(this.coldPool[k]); }

  // Storms' rain-cooled air spreads as a density current: at Fr sqrt(g h dT / T) (coldPoolFroude),
  // down the slope of its weight h dT (the pressure it adds at the ground). The pool's edge moves at
  // that speed where its weight falls away within the cell's neighbours; inside the pool, where it is
  // even, the air hardly moves (the gravity current's own flow grows from its middle to its head).
  coldPoolSpread() {
    const { nx, ny, dx } = this, p = this.params, n = nx * ny, weight = new Float64Array(n);
    for (let k = 0; k < n; k++) weight[k] = this.coldPool[k] > 0 ? this.coldPool[k] * this.coldPoolDepthAt(k) : 0;
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const k = y * nx + x, e = Math.min(nx - 1, x + 1), w = Math.max(0, x - 1), north = Math.max(0, y - 1), south = Math.min(ny - 1, y + 1);
      let most = 0;
      for (let yy = north; yy <= south; yy++) for (let xx = w; xx <= e; xx++) most = Math.max(most, weight[yy * nx + xx]);
      if (!(most > 0)) continue;
      const gx = (weight[y * nx + e] - weight[y * nx + w]) / ((e - w) * dx), gy = (weight[north * nx + x] - weight[south * nx + x]) / ((south - north) * dx), size = Math.hypot(gx, gy);
      if (!(size > 0)) continue;
      const speed = p.coldPoolFroude * Math.sqrt(GRAVITY * most / this.theta[k]) * Math.min(1, size * 2 * dx / most);
      this.coldPushU[k] -= speed * gx / size; this.coldPushV[k] -= speed * gy / size;
    }
  }

  // How far east a column is across the geography (0 at its western edge, 1 at its eastern, and 1 beyond).
  // Share of lid air (0-1) in the 700 mb air entering across the southern side at column x under the 700 mb wind w
  // (m/s): its back-trajectory to lidSourceSouthKm south of the map, west of the plateau's edge or not, thinned on the way.
  southLidShare(x, w) {
    const p = this.params;
    if (!(w.v > 0.5)) return this.eastShare(x) < 0.5 ? 1 : 0;   // (no inflow from the south to follow back: the old rule)
    const back = x - (w.u / w.v) * p.lidSourceSouthKm * 1000 / this.dx, travelDays = p.lidSourceSouthKm * 1000 / w.v / DAY;
    return (1 - ramp(this.eastShare(back), 0.5 - p.lidEdgeShare, 0.5 + p.lidEdgeShare)) * Math.exp(-travelDays / p.emlLifetimeDays);
  }
  eastShare(x) { const p = this.params; return clamp((x + this.geographyOffset) / ((p.geographyColumns ?? this.nx) - 1), 0, 1); }
  // The ground at a cell (m): the slope with the map's hills on it (groundReliefM).
  groundAt(x, y) { const relief = this.params.groundReliefM; return this.terrainAt(x) + (relief ? relief[y * this.nx + x] ?? 0 : 0); }
  terrainAt(x) { const p = this.params; return p.terrainEastM + (p.terrainWestM - p.terrainEastM) * (1 - this.eastShare(x)) ** p.terrainShape; }
  // Moves the map along the geography toward its target, at most geographyRate cells per hour.
  // The air, the storms and their cold pools stay where they are on the map; the ground under
  // them changes by a few miles an hour, and the dryline and the lee trough follow it.
  driftGeography(dt) {
    const gap = this.geographyTarget - this.geographyOffset;
    if (!gap || !(this.geographyRate > 0)) return;
    const move = Math.min(Math.abs(gap), this.geographyRate * dt / 3600);
    this.geographyOffset += Math.sign(gap) * move;
    this.world.forEachCell((cell, x, y) => { cell.terrain.elevationM = this.groundAt(x, y); });
    this.geographyVersion++;
  }

  // The Gulf's air (g/kg) for the outer model's air near the ground at a place: gulfMixingRatio
  // plus the outer model's moisture anomaly there (about the map's own place, as the temperature),
  // and a forecast run's own error in it (ensemblePerturbation.js; 0 in the live world).
  gulfAir(outer) {
    const p = this.params, q = this.model.params;
    // (The mean falls northward, as the outer model carries it: minus. Until 2026-10-19 it was
    // added, so the Gulf's air grew moister northward; the row weighting in inflowMoisture hid it.)
    // Measured from the coast, gulfCoastSouthKm south of the map's middle.
    const anomaly = outer.surfaceQ - ((q.surfaceMoistureGradientGkgPer1000Km ?? 0) + p.gulfNorthwardFallGkgPer1000Km) * (outer.north + p.gulfCoastSouthKm * 1000) / 1e6;
    return clamp(p.gulfMixingRatio + anomaly + (this.gulfMoistureErrorGkg ?? 0), p.dryMixingRatio, p.gulfMixingRatio + p.gulfMoistMoreGkg);
  }

  // Moisture of the air entering the map: Gulf air along the south-eastern side, continental
  // air to the north, dry air off the high ground to the west. It is also what the air on the map
  // is drawn toward over airMassRelaxationDays, as its temperature is (2026-10-16; until then the
  // air was only ever dried, toward continentalHumidity of what its temperature allows, and Gulf
  // air in a warm sector at 16 g/kg was drawn toward about 9).
  inflowMoisture(x, y, outer = this.outerAt(x, y)) {
    // The Gulf's share is by how far east (off the high ground) a place is; how its air thins
    // northward is the outer model's own (gulfAir: its surface moisture and that field's
    // north-south fall). 2026-10-19: it also fell from all to 0.45 by the map's row, which counted
    // the northward fall twice and kept the most moisture and CAPE on the map's southern row.
    const p = this.params, east = this.eastShare(x);
    const gulf = ramp(east, 0.1, 0.4);
    // Continental air holds the moisture its temperature allows (continentalHumidity of
    // saturation, at most continentalMixingRatio): air from the cold north is dry because it is
    // cold, which is the dryness behind a cold front.
    const continental = Math.min(p.continentalMixingRatio, this.continentalMoisture(outer, this.groundAt(x, y)));
    return p.dryMixingRatio + (continental - p.dryMixingRatio) * ramp(east, 0.05, 0.3) + (Math.max(continental, this.gulfAir(outer)) - continental) * gulf;
  }

  // Moisture (g/kg) continental air of the air mass the outer model has here can hold at
  // continentalHumidity.
  continentalMoisture(outer, terrain) {
    const pressure = 1000 * Math.exp(-terrain / 8434.5), temperatureC = this.airMassTheta(outer, terrain) * (pressure / 1000) ** KAPPA - 273.15;
    const vapour = 6.112 * Math.exp(17.67 * temperatureC / (temperatureC + 243.5));
    return this.params.continentalHumidity * 622 * vapour / (pressure - vapour);
  }

  // Semi-Lagrangian transport by the low-level (or given) wind; air entering takes the
  // properties of its source. The value at the departure point is read with cubic
  // interpolation held within the four nearest values (quasi-monotone, Bermejo and Staniforth
  // 1992). Linear interpolation spreads an edge by a cell or more a day wherever the wind is
  // slow across it, which is exactly at fronts and the dryline.
  //
  // Air entering across the map's edge comes from where the outer model is all that is known.
  // It keeps the departure from that (inflowOf) the air at the edge has, fading over
  // edgeMemoryCells of its way in from beyond, as a limited-area model's boundary zone relaxes
  // toward its driving model; where keeps(sx, sy) is false what enters is inflowOf's alone (a
  // source such as the plateau's lid air). 2026-10-19: until then the edge row took inflowOf's
  // value every step, so the regional air masses, fronts and rain-cooled air stopped one cell
  // short of the edge and the edge rows jumped up to 40-50 F from their neighbours.
  advect(field, windOf, inflowOf, dt, keeps = () => true) {
    const { nx, ny, dx } = this, out = new Float64Array(field.length), memory = this.params.edgeMemoryCells;
    const at = (i, j) => field[clamp(j, 0, ny - 1) * nx + clamp(i, 0, nx - 1)];
    const cubic = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const w = windOf(x, y), sx = x - w.u * dt / dx, sy = y + w.v * dt / dx;   // rows count southward
      if (sx < 0 || sy < 0 || sx > nx - 1 || sy > ny - 1) {
        const ex = clamp(Math.round(sx), 0, nx - 1), ey = clamp(Math.round(sy), 0, ny - 1), inflow = inflowOf(ex, ey, x, y);
        const beyond = Math.max(-sx, sx - (nx - 1), -sy, sy - (ny - 1));
        out[y * nx + x] = keeps(ex, ey) ? inflow + (field[ey * nx + ex] - inflow) * Math.exp(-beyond / memory) : inflow;
        continue;
      }
      const x0 = Math.min(nx - 2, Math.floor(sx)), y0 = Math.min(ny - 2, Math.floor(sy)), tx = sx - x0, ty = sy - y0;
      const rows = [-1, 0, 1, 2].map(j => cubic(at(x0 - 1, y0 + j), at(x0, y0 + j), at(x0 + 1, y0 + j), at(x0 + 2, y0 + j), tx));
      const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
      out[y * nx + x] = clamp(cubic(rows[0], rows[1], rows[2], rows[3], ty), Math.min(a, b, c, d), Math.max(a, b, c, d));
    }
    field.set(out);
  }

  // Heating of the air by the ground (0-1 of its early-afternoon peak) at a local solar hour:
  // it turns positive a while after sunrise and negative again before sunset.
  sunshine(localHour) { const p = this.params, start = p.sunriseLocal + p.heatingLagHours, end = p.sunsetLocal - p.heatingLagHours; return Math.max(0, Math.sin(Math.PI * (localHour - start) / (end - start))); }

  step() {
    const p = this.params, dt = p.stepSeconds;
    this.driftGeography(dt);
    if (this.slideMs || this.slideNorthMs || this.timingErrorMs) {
      // Slide first, then read the heights at the new place before the model moves on, so
      // that their change over the step is the passing weather and not the slide itself.
      const length = this.model.lengthX;
      // Systems running ahead of the model are the same as reading the model further back.
      this.origin.x = ((this.origin.x + (this.slideMs - this.timingErrorMs) * dt) % length + length) % length;
      this.origin.y += this.slideNorthMs * dt;
      this.timingLeadM += this.timingErrorMs * dt;
      const mid = this.previousMid ??= new Float64Array(this.nx * this.ny);
      for (let y = 0; y < this.ny; y++) for (let x = 0; x < this.nx; x++) mid[y * this.nx + x] = this.outerAt(x, y).midPsi;
    }
    this.model.advance(dt * p.tempo);
    this.hourUtc += dt / 3600;
    this.fill(dt);
  }

  // Advances the regional processes by dt seconds and writes every cell.
  fill(dt) {
    const p = this.params, { nx, ny } = this, world = this.world, f0 = this.model.params.f0;
    const localHour = (((this.hourUtc + p.utcOffsetHours) % 24) + 24) % 24;
    const sun = this.sunshine(localHour), daytime = sun > 0;
    const outers = new Array(nx * ny);
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) outers[y * nx + x] = this.outerAt(x, y);

    this.coldDome(outers);
    this.cycloneDevelopment(outers, dt);
    this.thermalBalance(outers);
    this.leeTroughField(outers);
    this.coldPush();
    if (dt > 0) {
      // Air masses move with the low-level wind, the elevated mixed layer with the 700 mb wind.
      const inflowCos = Math.cos(p.airMassInflowDeg * Math.PI / 180), inflowSin = Math.sin(p.airMassInflowDeg * Math.PI / 180);
      const lowWind = (x, y) => {
        const k = y * nx + x, w = this.windAt(outers[k], 900), mixed = daytime ? this.momentumMixing(this.mixedDepth[k]) : 0, aloft = this.windAt(outers[k], 700);
        // Friction in the layer turns the balanced wind toward low pressure, so the air runs
        // into troughs, fronts among them, and draws their air masses together.
        const bu = w.u + 0.85 * (this.thermalU[k] + this.leeU[k]), bv = w.v + 0.85 * (this.thermalV[k] + this.leeV[k]);
        const u = bu * inflowCos - bv * inflowSin + this.ageoU[k], v = bu * inflowSin + bv * inflowCos + this.ageoV[k];
        return { u: u + mixed * (aloft.u - u) + this.coldPushU[k], v: v + mixed * (aloft.v - v) + this.coldPushV[k] };
      };
      const midWind = (x, y) => this.windAt(outers[y * nx + x], 700);
      // After sunset the air at the ground decouples from the night-time jet above it: the moisture near the ground comes
      // north with the slower wind there, nightMoistureWindShare of the low-level wind, while by day the mixed layer moves
      // as one. (2026-10-26: carried at the jet's 40-47 kt, the moist air spread from 17% to 73% of the map between 00Z
      // and 06Z on seed 1000 day 2 and MLCAPE peaked at dawn, 3,667 at 12Z against 1,446 at 21Z; four reviewers in two
      // rounds found instability peaking overnight. docs/METEOROLOGIST-REVIEW-2026-10-25-evening.md.)
      const moistWind = daytime ? lowWind : (x, y) => { const v = lowWind(x, y); return { u: v.u * p.nightMoistureWindShare, v: v.v * p.nightMoistureWindShare }; };
      if (p.carryDeparture) {
        // The map's air is the large-scale air where the map now is, plus its own departure from it
        // (fronts it has sharpened, storms' cooled air, the day's heating), which moves with the
        // map's wind. (2026-10-23: the map's air was moved whole, and on a sliding day it caught up
        // with the large-scale air beneath only over airMassRelaxationDays: 4 K behind on average,
        // read as cold domes under 1036-1046 hPa highs in 85 F air. Moving the large-scale air as
        // well, by the map's wind less the lower layer's, put it 5.7 K behind: the two winds differ
        // steadily. docs/FIX-PLAN-2026-10-22.md, "Regional pressure: the slide lag".)
        const target = new Float64Array(nx * ny), was = this.lastTarget;
        for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) target[y * nx + x] = this.airMassTheta(outers[y * nx + x], world.cells[y][x].terrain.elevationM);
        for (let k = 0; k < nx * ny; k++) this.theta[k] -= was ? was[k] : target[k];
        this.advect(this.theta, lowWind, () => 0, dt);
        for (let k = 0; k < nx * ny; k++) this.theta[k] += target[k];
        this.lastTarget = target;
      } else this.advect(this.theta, lowWind, (sx, sy) => this.airMassTheta(outers[sy * nx + sx], world.cells[sy][sx].terrain.elevationM), dt);
      this.frontalMixing(lowWind, dt);
      // The Gulf's air along the map's south-eastern edge (it sets how deep the moisture coming back is).
      let gulf = 0, count = 0;
      for (let x = Math.floor(0.4 * nx); x < nx; x += 2) { gulf += this.gulfAir(outers[(ny - 1) * nx + x]); count++; }
      this.gulfSupply = gulf / count;
      this.advect(this.moisture, moistWind, (sx, sy) => (p.westInflowDry && sx === 0 ? Math.min(p.dryMixingRatio + 1, this.inflowMoisture(sx, sy, outers[sy * nx + sx])) : this.inflowMoisture(sx, sy, outers[sy * nx + sx])), dt, sx => !(p.westInflowDry && sx === 0));
      this.advect(this.coldPool, lowWind, () => 0, dt);
      this.advect(this.capLift, midWind, () => 0, dt);
      this.advect(this.anvil, (x, y) => this.windAt(outers[y * nx + x], 250), () => 0, dt, () => false);
      const thin = Math.exp(-dt / (p.anvilHours * 3600));
      for (let k = 0; k < this.anvil.length; k++) this.anvil[k] *= thin;
      // The moist layer's depth goes with its air; air entering from the Gulf side is shallow
      // while the Gulf is still recovering from a front.
      const returnTop = p.moistReturnShallowM + (p.moistLayerTopM - p.moistReturnShallowM) * ramp(this.gulfSupply, p.gulfScouredMixingRatio, p.gulfMixingRatio - 1);
      this.advect(this.moistTop, moistWind, (sx, sy) => (this.eastShare(sx) > 0.3 ? returnTop : p.moistLayerTopM), dt);
      // Lid air entering across the western side (and the western half of the southern side) has
      // come off the plateau beyond the map, so it is all lid air, as hot as its source; elsewhere
      // what enters is what the edge itself holds. (Until 2026-10-16 the share came from the edge
      // cell's own terrain, about 1,050 m: the lid never covered more than 0.6-0.7 of the moist
      // air, 700 mb stayed near 9 C and the cap was gone by 21Z almost everywhere.)
      const lidIn = (sx, sy) => (sx === 0 ? 1 : sy === ny - 1 ? this.southLidShare(sx, midWind(sx, sy)) : 0);
      const offPlateau = (sx, sy) => lidIn(sx, sy) > 0;
      // The lid's warmth is its source's: the outer model's warmth where the air left the high ground, lidSourceSouthKm back
      // along the 700 mb wind, not at the edge it crosses. (2026-12-07: taken at the edge, a trough near the map's western
      // side gave the lid entering there that trough's cold: on seed 1's High day the lid over the warm sector was 310.6 K
      // and 700 mb 6 C, where the air it came from, ahead of the trough, was 313-321 K.)
      const lidSource = (sx, sy) => {
        const w = midWind(sx, sy), speed = Math.hypot(w.u, w.v) || 1, back = p.lidSourceSouthKm * 1000 / this.dx;
        const upstream = this.outerAt(sx - w.u / speed * back, sy + w.v / speed * back);
        return p.lidSourceThetaK + p.temperatureShare[700] * (upstream.layerK - this.referenceLayerK);
      };
      const terrainLid = (sx, sy) => ramp(world.cells[sy][sx].terrain.elevationM, p.emlSourceTerrainM - 300, p.emlSourceTerrainM);
      // The lid's warmth is carried as the lid air's own: its heat (warmth times share of lid air) and its share move
      // together and the warmth is the one over the other, so air with little or no lid in it does not mix its stale value
      // into a plume's. (2026-12-07: carried on its own, the field kept cooling for days wherever no lid air was, and a new
      // plume's leading part was interpolated with those values: over the warm sector on seed 1's High day the lid was
      // 310.6 K, 5-10 K under the 313-321 K it left the plateau with, and the cap 700 mb median 6 C.)
      const lidInflow = (sx, sy) => { const share = lidIn(sx, sy); return share > 0 ? Math.max(share, terrainLid(sx, sy)) : terrainLid(sx, sy); };
      const heat = Float64Array.from(this.eml, (share, k) => share * this.lidTheta[k]);
      this.advect(heat, midWind, (sx, sy) => { const share = lidIn(sx, sy), k = sy * nx + sx; return share > 0 ? lidInflow(sx, sy) * lidSource(sx, sy) : lidInflow(sx, sy) * this.lidTheta[k]; }, dt, (sx, sy) => !offPlateau(sx, sy));
      this.advect(this.eml, midWind, lidInflow, dt, (sx, sy) => !offPlateau(sx, sy));
      for (let k = 0; k < heat.length; k++) if (this.eml[k] > 1e-3) this.lidTheta[k] = Math.min(p.lidMaxThetaK, heat[k] / this.eml[k]);
    }

    world.validHourUtc = this.hourUtc;
    world.forEachCell((cell, x, y) => {
      const k = y * nx + x, outer = outers[k], terrain = cell.terrain.elevationM;
      // The wind just above the ground (balanced wind near 900 mb with the departure of the
      // night-time jet): what stirs the air near the ground.
      const g900 = this.windAt(outer, 900), stir = Math.hypot(g900.u + this.thermalU[k] + this.leeU[k] + this.ageoU[k], g900.v + this.thermalV[k] + this.leeV[k] + this.ageoV[k]);
      // The sun that gets through the last step's cloud, and the share of the night's cooling the cloud lets through.
      const hc = p.heatingCloudCut, cc = p.coolingCloudCut;
      const sunHere = sun * clamp(1 - hc.low * this.cloudLow[k] - hc.mid * this.cloudMid[k] - hc.high * this.cloudHigh[k], 0.15, 1);
      const clearNight = clamp(1 - cc.low * this.cloudLow[k] - cc.mid * this.cloudMid[k] - cc.high * this.cloudHigh[k], 0.1, 1);
      if (dt > 0) {
        // The air mass stays tied to the air near the ground in the outer model over a couple of
        // days: its temperature, and its moisture (the air coming in here would have; see
        // inflowMoisture): moist where the large-scale flow has brought the Gulf's air, dry where
        // a front has swept it away or the air came from a cold land.
        const relax = clamp(dt / (p.airMassRelaxationDays * DAY), 0, 1);
        this.theta[k] += (this.airMassTheta(outer, terrain) - this.theta[k]) * relax;
        this.moisture[k] += (this.inflowMoisture(x, y, outer) - this.moisture[k]) * relax;
        this.eml[k] *= Math.exp(-dt / (p.emlLifetimeDays * DAY));
        this.lidTheta[k] = Math.min(p.lidMaxThetaK, this.lidTheta[k] - p.lidCoolingKPerDay * dt / DAY);
        if (daytime) {
          // The sun warms the rain-cooled layer at the rate the ground heats the air there (less over
          // wet ground), through its depth: a 4 K pool (about 750 m deep) goes in about five hours of
          // full sun, a deeper or colder one takes longer. (2026-10-16; it faded over 3 hours whatever
          // its size, and outflow boundaries lasted 1.5 hours.) At night nothing warms it but mixing.
          const dryHere = 1 - ramp(this.surfaceMixingRatio[k] || this.moisture[k], p.dryMixingRatio + 1, p.gulfMixingRatio - 3);
          const heating = (p.heatingMoistWm2 + (p.heatingDryWm2 - p.heatingMoistWm2) * dryHere) * (1 - p.wetGroundHeatingCut * this.wetGround[k]) * sunHere;
          if (this.coldPool[k] > 0) this.coldPool[k] = Math.max(0, this.coldPool[k] - heating * dt / (RHO_AIR * 1005 * this.coldPoolDepthAt(k)));
        }
        if (this.coldPool[k] > 0) {
          const richardson = GRAVITY * this.coldPool[k] * this.coldPoolDepthAt(k) / this.theta[k] / Math.max(1, stir * stir);
          this.coldPool[k] *= Math.exp(-stir * dt / (p.coldPoolMixingKm * 1000) * p.nightRichardson / (richardson + p.nightRichardson));
        }
        if (this.coldPool[k] < p.coldPoolLeastK) this.coldPool[k] = 0;
        const mesoLift = Math.min(p.mesoLiftMaxMs, Math.max(0, Number(cell.features?.isentropicLiftMs) || 0) + Math.max(0, Number(cell.features?.jetConvergenceLiftMs) || 0));
        this.capLift[k] = this.capLift[k] * Math.exp(-dt / (p.capLiftHours * 3600)) + (p.capLiftRatio - 1) * outer.ascentKh * dt / 3600 + p.mesoCapLiftShare * mesoLift * p.capLapseGapKPerM * dt;
        // The outer model's ascent is the mid troposphere's (about 500 mb, ascentMidLevelMslM); the vertical motion grows from
        // nothing at the ground up to it, so the moist layer's top moves at the share of it its height above the ground gives.
        // (2026-11-16: the full mid-level rate everywhere lifted a 700 m moist layer on 1,000 m ground to 1,200 m like a deep one
        // on the low plains: 67-69 F dewpoints through deep afternoon mixed layers under the lid's source, MLCAPE peaks of
        // 4,300-4,900 J/kg on the high ground once the sounding kept the mixed layer's moisture.)
        const liftMs = outer.ascentKh / 3600 / p.ascentCoolingPerMetre * clamp((this.moistTop[k] - terrain) / Math.max(1, p.ascentMidLevelMslM - terrain), 0, 1);
        this.moistTop[k] = clamp(this.moistTop[k] + liftMs * dt + (p.moistLayerTopM - this.moistTop[k]) * clamp(dt / (p.moistTopDays * DAY), 0, 1), 600, 3500);
      }
      const leePressureHpa = this.leeHpa[k], leeU = this.leeU[k], leeV = this.leeV[k];
      // Rain-cooled air is heavier: the pressure under it is higher (the storm's mesohigh).
      const coldPoolHpa = this.coldPool[k] > 0 ? RHO_AIR * GRAVITY * this.coldPoolDepthAt(k) * this.coldPool[k] / this.theta[k] / 100 : 0;
      const surfacePressure = (1013 + leePressureHpa + this.thermalHpa[k] + coldPoolHpa + this.balancedPressureHpa(outer)) * Math.exp(-terrain / 8434.5);
      const seaLevelPressure = surfacePressure / Math.exp(-terrain / 8434.5);
      const anomaly = outer.layerK - this.referenceLayerK;
      // 700 mb: the ordinary troposphere, or the lid where its air is and is warmer; then what
      // large-scale ascent or sinking has done to the capping layer.
      const ordinary700 = p.reference700C + p.temperatureShare[700] * anomaly, lid700 = this.lidTheta[k] * 0.7 ** KAPPA - 273.15;
      // The cold dome: its coldness fades to none at its top, and the lid's air rides up over it.
      const dome = this.domeDepth[k], z700 = Math.max(600, 3050 - terrain), coldAt = z => (dome > 0 ? this.domeDeficit[k] * Math.max(0, 1 - z / dome) : 0);
      const lidCover = Math.min(1, this.eml[k] / p.lidFullShare), lidHere = lidCover * (1 - ramp(dome, z700 - 500, z700 + 500));
      const t700 = ordinary700 + lidHere * Math.max(0, lid700 - ordinary700) - this.capLift[k] - coldAt(z700) * 0.7 ** KAPPA;
      const adiabat500 = (t700 + 273.15) * (500 / 700) ** KAPPA - 273.15, ordinary500 = p.reference500C + p.temperatureShare[500] * anomaly;
      const t500 = ordinary500 + Math.min(0, adiabat500 - ordinary500) * p.emlLapseShare * this.eml[k], t250 = softMax(p.reference250C + p.temperatureShare[250] * anomaly, p.tropopauseC, 2);
      const theta700 = (t700 + 273.15) * (1000 / 700) ** KAPPA;

      // --- Boundary layer. The sun heats a mixed layer that first erodes the night's inversion,
      // then deepens through the air mass (potential temperature theta) and into the stable
      // air beneath 700 mb. Depths are above ground.
      // Convective adjustment: air near the ground left potentially warmer than the air at 700 mb
      // (cold air arriving aloft over a warm night, as behind a deep low) overturns and mixes down
      // toward it within about adjustHours. (2026-10-20: nothing tied the two, since 700 mb is the
      // outer model's; behind a 986 hPa low 700 mb fell to -5 C over a 25 C surface and the 850-700
      // mb layer was left at about 13 C/km.)
      if (dt > 0 && this.theta[k] > theta700 + p.adjustMarginK) this.theta[k] += (theta700 + p.adjustMarginK - this.theta[k]) * clamp(dt / (p.adjustHours * 3600), 0, 1);
      const airTheta = this.theta[k], height700 = Math.max(600, 3050 - terrain);
      const moistLayer = clamp(this.moistTop[k] - terrain, 50, 3000), airMassDepth = this.airMassDepth(terrain, k);
      const lapseAbove = Math.max(0.0015, Math.max(0.5, theta700 - airTheta) / Math.max(300, height700 - airMassDepth));   // K per m above it
      // (The cap sits over the cold dome where there is one: the lid's air rides over the dome's, so it starts no lower than the
      // dome's top, up to just under 700 mb. 2026-10-26: it started at the moist layer's top inside a 2,170 m dome, so a day's heat
      // went into 350 m of air and drove the ground to 112 F under 850 mb at 32 C, seed 31 day 3.)
      // (Only as far as the dome is cold: none at 3 K of deficit, all of it at 8 K. 2026-10-27: applied to every dome, the shallow,
      // barely cold remnants that cover most of the map in a morning, it deepened the mixing everywhere and halved the warm
      // sector's 60 F dewpoint area on seed 8181 day 2, 49% to 26%.)
      const domeCap = ramp(this.domeDeficit[k], 3, 8) * Math.min(this.domeDepth[k], height700 - 200);
      // (Under the elevated mixed layer the cap sits no lower than emlBaseMslM above sea level, as far as the lid covers: its air came
      // off the plateaus, and the sounding puts its base near 780 mb. 2026-10-27: it sat on a 400 m moist layer, so the day's heat
      // went into 400 m and brought the lid's air to the ground at 109 F over a 66 F dewpoint, seed 31 day 3.)
      const emlBase = lidCover * Math.min(Math.max(0, p.emlBaseMslM - terrain), height700 - 200);
      // (The candidates are blended where they cross, over capBlendM, rather than switched: 2026-10-27, the hard maximum flipped between
      // them from cell to cell and left 23 steps of more than 3 C a map in the 850 mb temperature.)
      const zCap = softMax(softMax(softMax(airMassDepth, moistLayer, p.capBlendM), domeCap, p.capBlendM), emlBase, p.capBlendM), topBelow = airTheta + lapseAbove * (zCap - airMassDepth);
      const lidOver = Math.min(1, this.eml[k] / p.lidFullShare) * (1 - ramp(this.domeDepth[k], height700 - 500, height700 + 500));
      // (The jump fades in as the cap's base comes 150-350 m under 700 mb, where it switched on at 150 m: a seam; 2026-10-26.)
      const jump = p.capInversionShare * lidOver * Math.max(0, theta700 - topBelow) * ramp(height700 - zCap, 150, 350);
      const column = columnProfile(airTheta, airMassDepth, lapseAbove, zCap, jump, theta700, height700);
      // How dry the air at the ground was a step ago: dry air over dry ground is heated harder,
      // mixes deeper and dries further, which is what sharpens the dryline.
      const dryness = 1 - ramp(this.surfaceMixingRatio[k] || this.moisture[k], p.dryMixingRatio + 1, p.gulfMixingRatio - 3);
      if (dt > 0) {
        // Wet ground puts part of the sun's energy into evaporation instead of heating the air.
        const wet = this.wetGround[k];
        if (daytime) {
          // A hotter ground sends more of the sun's energy back to the sky as infrared (about 4 sigma T^3, 6 W/m2 for each kelvin near
          // 300 K), leaving less to heat the air: the heating falls by longwaveWm2PerK for each kelvin the mixed layer is above
          // longwaveRefK at the ground; dry ground's skin runs drySkinExcessK hotter than the air in full sun (moist ground about as warm
          // as the air), and the infrared leaves from the skin. (2026-10-27: without it a shallow layer over dry ground kept taking the full flux and reached
          // 43-46 C at 7 pm, where real May Plains soundings reach 39 C; seed 31 day 3 had 109-110 F.)
          const groundK = this.mixedTheta[k] * (surfacePressure / 1000) ** KAPPA + p.drySkinExcessK * dryness * (1 - wet) * sunHere, longwave = p.longwaveWm2PerK * Math.max(0, groundK - p.longwaveRefK);
          this.heat[k] += Math.max(0, (p.heatingMoistWm2 + (p.heatingDryWm2 - p.heatingMoistWm2) * dryness) * (1 - p.wetGroundHeatingCut * wet) * sunHere - longwave * sunHere) / 1200 * dt;
          this.moisture[k] += p.wetGroundMoisteningGkgH * wet * sunHere * dt / 3600;
          this.wetGround[k] = wet * Math.exp(-sun * dt / (p.wetGroundDryingDays * 0.45 * DAY));
        }
        else if (this.heat[k] > 0) {
          // Sunset: the heated layer is left above the ground as a residual layer.
          this.eveningTheta[k] = this.surfaceTheta(k, airTheta, column);
          this.residualHeat[k] = this.heat[k]; this.eveningExcess[k] = Math.max(0, this.mixedTheta[k] - airTheta); this.eveningDepth[k] = this.mixedDepth[k];
          this.heat[k] = 0; this.sunsetHour = this.hourUtc;
        }
        const fade = Math.exp(-dt / (p.residualHeatHours * 3600));
        this.residualHeat[k] *= fade; this.eveningExcess[k] *= fade;
      }
      const nightHours = daytime ? 0 : Math.max(0, this.hourUtc - (this.sunsetHour ?? this.hourUtc - 6));
      // At night the ground loses heat to the sky and cools the air next to it, the more so the
      // drier the air (moist air sends more back down). How much of that the air near the ground
      // keeps depends on the wind: a calm night lets a shallow layer cool and decouple, a windy
      // one (the night-time jet over the warm sector) keeps stirring warmer air down, and cools
      // perhaps a third as much. (2026-10-19: until then every place cooled 11-21 K whatever
      // the wind, so the moist air was saturated by midnight and dry air fell into the 20s F.)
      const windShare = p.nightWindFloor + (1 - p.nightWindFloor) / (1 + (stir / p.nightWindMs) ** 2);
      // (How much of the night's cooling has been let through so far: each step's part of it by
      // that step's cloud, so cloud coming in stops the cooling but does not undo what is done.
      // 2026-11-16: it was all of it by the cloud of the moment, so stratus forming at 3 am warmed
      // the ground back at once. A world that starts at night starts from the curve so far.)
      const shape = h => 1 - Math.exp(-Math.max(0, h) / p.nightCoolingHours);
      if (daytime) this.nightShape[k] = 0;
      else if (Number.isNaN(this.nightShape[k])) this.nightShape[k] = shape(nightHours) * clearNight;
      else if (dt > 0) this.nightShape[k] += (shape(nightHours) - shape(nightHours - dt / 3600)) * clearNight;
      const nightDrop = p.nightCoolingK * (p.nightMoistShare + (1 - p.nightMoistShare) * dryness) * windShare * this.nightShape[k];
      const surfaceTheta = daytime ? this.surfaceTheta(k, airTheta, column) : Math.max(airTheta - p.nightCoolingK, this.eveningTheta[k] - nightDrop);
      // After sunset the day's mixed layer does not vanish at once: the layer the ground's air is
      // mixed through shrinks from the evening's depth toward the night's 150 m as the air near the
      // ground decouples, sooner on a calm night than under a stirring wind (windShare). (2026-11-16:
      // a switch at sunset handed the ground the moist layer's undiluted vapour in one half-hour:
      // domain-mean dewpoint +1.3 F and SBCAPE 1,891 to 2,189 J/kg at 00:30Z, where real evening
      // dewpoint rises take 1-2 hours.)
      const depth = daytime ? this.mixedDepth[k] : 150 + Math.max(0, this.eveningDepth[k] - 150) * Math.exp(-nightHours * windShare / p.duskCollapseHours);
      if (daytime) {
        // Over the high ground the day's deepest, hottest mixed layer is the lid's air (what is
        // left of it aloft after sunset is the elevated mixed layer): the lid takes on its
        // potential temperature, but cooler hours of the day do not cool it.
        const source = ramp(terrain, p.emlSourceTerrainM - 300, p.emlSourceTerrainM) * ramp(depth, 1200, 2200);
        this.eml[k] = Math.max(this.eml[k], source);
        if (dt > 0 && source > 0 && this.mixedTheta[k] > this.lidTheta[k]) this.lidTheta[k] = Math.min(p.lidMaxThetaK, this.lidTheta[k] + source * (this.mixedTheta[k] - this.lidTheta[k]) * clamp(dt / 3600, 0, 1));
      }
      // Moisture: the mixed layer holds the moist layer's vapour, diluted by the dry air it
      // entrains once it grows deeper than the moist layer.
      const moistDepth = moistLayer;
      const mixingRatio = depth <= moistDepth ? this.moisture[k] : (this.moisture[k] * moistDepth + p.dryMixingRatio * (depth - moistDepth)) / depth;
      this.surfaceMixingRatio[k] = mixingRatio;
      // Where the mixed layer has grown well past the moist layer, the moisture is carried up
      // and away on the stronger winds aloft: the moist layer itself erodes there by day (and is
      // replaced from the east and south at night, when the dryline retreats).
      if (dt > 0 && daytime && depth > 1.15 * moistDepth) this.moisture[k] += (mixingRatio - this.moisture[k]) * clamp(dt / (p.moistureErosionHours * 3600), 0, 1);
      const exner = (surfacePressure / 1000) ** KAPPA;
      let temperatureK = (surfaceTheta - this.coldPool[k]) * exner, dewpointK = dewpointFromMixingRatio(mixingRatio, surfacePressure);
      if (this.coldPool[k] > 0) {
        // Rain-cooled air: the part of its cooling that evaporation could do (toward the air's
        // wet bulb) brought its vapour; the rest is air from the downdraught, arriving below
        // saturation (coldPoolHumidity).
        const air = temperatureK + this.coldPool[k] * exner, wetBulb = wetBulbK(air, Math.min(air, dewpointK), surfacePressure);
        const evaporated = Math.min(this.coldPool[k] * exner, p.coldPoolEvaporationShare * (air - wetBulb));
        const moist = mixingRatio + 1005 * evaporated / LATENT_HEAT * 1000, most = p.coldPoolHumidity * mixingRatioAt(temperatureK, surfacePressure);
        dewpointK = dewpointFromMixingRatio(Math.min(moist, most), surfacePressure);
      }
      if (!daytime) {
        // Near saturation the night's cooling goes into dew on the ground (and fog where it is
        // calm): the heat the vapour gives up as it condenses holds the air back, so the air and
        // its dewpoint then fall together, at 1 / (1 + L dqs/dT / cp) of the clear-air rate
        // (about a third). The wind keeps the air at screen height that much short of saturation
        // (nightSpreadK, calm to windy), while the dew forms on the colder ground below it.
        const cooling = Math.max(0, (this.eveningTheta[k] - surfaceTheta) * exner), before = temperatureK + cooling;
        const keep = p.nightSpreadK[0] + (p.nightSpreadK[1] - p.nightSpreadK[0]) * ramp(stir, p.nightSpreadWindMs[0], p.nightSpreadWindMs[1]);
        const free = Math.min(cooling, Math.max(0, before - dewpointK - keep)), rest = cooling - free;
        if (rest > 0) {
          const qs = mixingRatioAt(dewpointK, surfacePressure) / 1000, gamma = LATENT_HEAT ** 2 * qs / (1005 * 461.5 * dewpointK * dewpointK), slowed = rest / (1 + gamma);
          temperatureK = before - free - slowed; dewpointK -= slowed;
        }
        this.nightTheta[k] = temperatureK / exner + this.coldPool[k];
      }
      dewpointK = Math.min(temperatureK, dewpointK);

      // --- Winds. Above the boundary layer the wind is the balanced wind. Within it by day the
      // wind is the layer's own (see mixedLayerFriction); at night the layer is cut off from
      // the ground and its departure from balance rotates freely.
      const geo850 = this.windAt(outer, 850), geoSurface = this.windAt(outer, 1000);
      // The pressure pattern owed to the low-level air fades upward through that air.
      const z850 = Math.max(0, 1460 - terrain), thermalShare850 = clamp(1 - z850 / height700, 0, 1);
      // (The deep cold air's weight is less at 850 mb by ((h - z) / h)^2 of a dome h deep.)
      const domeShare850 = this.domeDepth[k] > z850 ? ((this.domeDepth[k] - z850) / this.domeDepth[k]) ** 2 : 0;
      geo850.u += 0.7 * leeU + thermalShare850 * (this.thermalU[k] - this.domeU[k]) + domeShare850 * this.domeU[k]; geo850.v += 0.7 * leeV + thermalShare850 * (this.thermalV[k] - this.domeV[k]) + domeShare850 * this.domeV[k];
      geoSurface.u += leeU + this.thermalU[k]; geoSurface.v += leeV + this.thermalV[k];
      // The jet's nose, jetNoseM above the ground: the level the night-time jet is strongest at, over the night's inversion
      // and under 850 mb (300-800 m in the Plains; Bonner 1968, Whiteman et al. 1997). Its balanced wind is between the
      // ground's and 850 mb's; by day it takes the mixed layer's wind, and after sunset its departure from balance swings
      // round as 850 mb's does (Blackadar 1957). (2026-10-26: with nothing between the ground and 850 mb, the jet's turning
      // and speed-up in the lowest kilometre were interpolated away: 0-1 km helicity stayed flat overnight, median 85 to 82,
      // where 1,358 real May Plains soundings double, 53 to 102, and their stormiest tenth 194 to 308.)
      const noseShare = clamp(p.jetNoseM / Math.max(1, z850), 0, 1), geoNose = { u: geoSurface.u + (geo850.u - geoSurface.u) * noseShare, v: geoSurface.v + (geo850.v - geoSurface.v) * noseShare };
      const layerTurn = p.mixedLayerTurnDeg * Math.PI / 180, layerCos = Math.cos(layerTurn), layerSin = Math.sin(layerTurn);
      const meanU = (1 - p.mixedLayerFriction) * 0.5 * (geoSurface.u + geo850.u), meanV = (1 - p.mixedLayerFriction) * 0.5 * (geoSurface.v + geo850.v);
      const layerWind = { u: meanU * layerCos - meanV * layerSin, v: meanU * layerSin + meanV * layerCos };
      if (dt > 0) {
        if (daytime) {
          // 850 mb takes the mixed layer's wind where the layer has grown up past it (over the
          // low plains that is late in the day, near the layer's top) and keeps its balanced
          // wind where it is still above the layer.
          const blend = clamp(dt / (2 * 3600), 0, 1), inside = ramp(depth - z850, 0, 300);
          this.ageoU[k] += (inside * (layerWind.u - geo850.u) - this.ageoU[k]) * blend; this.ageoV[k] += (inside * (layerWind.v - geo850.v) - this.ageoV[k]) * blend;
          const insideNose = ramp(depth - p.jetNoseM, 0, 300);
          this.noseU[k] += (insideNose * (layerWind.u - geoNose.u) - this.noseU[k]) * blend; this.noseV[k] += (insideNose * (layerWind.v - geoNose.v) - this.noseV[k]) * blend;
        } else {
          const turn = -f0 * dt, c = Math.cos(turn), s = Math.sin(turn), u = this.ageoU[k], v = this.ageoV[k];
          this.ageoU[k] = u * c - v * s; this.ageoV[k] = u * s + v * c;
          const nu = this.noseU[k], nv = this.noseV[k]; this.noseU[k] = nu * c - nv * s; this.noseV[k] = nu * s + nv * c;
        }
      }
      const w850 = { u: geo850.u + this.ageoU[k], v: geo850.v + this.ageoV[k] }, nose = { u: geoNose.u + this.noseU[k], v: geoNose.v + this.noseV[k] };
      // A deep, dry mixed layer brings the mid-level wind down to the ground: west of the
      // dryline the afternoon wind turns westerly and strengthens, and the air converges on it.
      const mixedDown = daytime ? this.momentumMixing(depth) : 0, w700 = this.windAt(outer, 700);
      w850.u += mixedDown * (w700.u - w850.u) + 0.5 * this.coldPushU[k]; w850.v += mixedDown * (w700.v - w850.v) + 0.5 * this.coldPushV[k];
      nose.u += mixedDown * (w700.u - nose.u) + 0.75 * this.coldPushU[k]; nose.v += mixedDown * (w700.v - nose.v) + 0.75 * this.coldPushV[k];
      // Surface wind: the mixed layer's wind by day, the mean of the lowest levels at night,
      // slowed and turned toward low pressure by friction (more so at night).
      const between = (range, share) => range[0] + (range[1] - range[0]) * share;
      const deep = ramp(depth, p.surfaceMixedDepthM[0], p.surfaceMixedDepthM[1]);
      const richardson = GRAVITY / airTheta * Math.max(0, airTheta - temperatureK / exner) * p.nightLayerM / Math.max(1, stir * stir), decoupled = richardson / (richardson + p.nightRichardson);
      // In the morning the ground stays cut off from the wind above until the mixed layer has worn
      // through the night's inversion (its first 300 m): until then the night's rule holds, and the
      // day's takes over as the inversion goes. (2026-10-21: the switch at sunrise doubled the
      // surface wind and backed it 40 degrees at once, so 0-1 km helicity peaked at 8-11 am.)
      const eroded = daytime ? (p.morningTransitionM > 0 ? ramp(depth, 0, p.morningTransitionM) : 1) : 0;
      const nightLow = { u: 0.5 * (geoSurface.u + w850.u), v: 0.5 * (geoSurface.v + w850.v) };
      const drag = between(p.surfaceWindShareNight, decoupled) + (between(p.surfaceWindShare, deep) - between(p.surfaceWindShareNight, decoupled)) * eroded;
      const turn = (between(p.surfaceBackingNightDeg, decoupled) + (between(p.surfaceBackingDeg, deep) - between(p.surfaceBackingNightDeg, decoupled)) * eroded) * Math.PI / 180;
      const low = { u: nightLow.u + (layerWind.u - nightLow.u) * eroded, v: nightLow.v + (layerWind.v - nightLow.v) * eroded };
      const base = { u: low.u + mixedDown * (w700.u - low.u), v: low.v + mixedDown * (w700.v - low.v) };
      const surfaceWind = { u: drag * (base.u * Math.cos(turn) - base.v * Math.sin(turn)) + this.coldPushU[k], v: drag * (base.u * Math.sin(turn) + base.v * Math.cos(turn)) + this.coldPushV[k] };

      // --- Write the cell.
      const set = (target, w) => { target.windSpeed = Math.hypot(w.u, w.v) * KT; target.windDirection = (Math.atan2(-w.u, -w.v) * 180 / Math.PI + 360) % 360; };
      cell.surface.pressure = surfacePressure; cell.surface.seaLevelPressure = seaLevelPressure;
      cell.surface.temperature = kelvinToF(temperatureK); cell.surface.dewpoint = kelvinToF(dewpointK);
      cell.surface.wind = { speed: Math.hypot(surfaceWind.u, surfaceWind.v) * KT, direction: (Math.atan2(-surfaceWind.u, -surfaceWind.v) * 180 / Math.PI + 360) % 360 };
      cell.jetNose = { heightAglM: p.jetNoseM, windSpeed: Math.hypot(nose.u, nose.v) * KT, windDirection: (Math.atan2(-nose.u, -nose.v) * 180 / Math.PI + 360) % 360 };
      // 850 mb: inside the mixed layer by day it has the mixed layer's temperature and moisture;
      // otherwise the air mass (with what is left of yesterday's heating) or the stable air above it.
      // (Above a shallow cold dome 850 mb is in the warmer air over it: the deficit comes back with height.)
      // (Over a dome, 850 mb is the warm air mass the dome undercut, less what coldness the dome still has at that height, or
      // the lid where 850 mb is up in it, whichever is warmer: the deficit is never added on top of the lid. 2026-10-26: it had
      // been, putting 850 mb at 34-37 C over 26-31 C surfaces and, by overturning, 700 mb at up to 20.5 C, against real May
      // Plains maxima of 32.8 and 16.4 C.)
      const overDome = dome > 0 ? Math.max(thetaNear(column, z850), airTheta + this.domeDeficit[k] - coldAt(z850)) : thetaNear(column, z850);
      const profile850 = overDome + (z850 < this.eveningDepth[k] ? this.eveningExcess[k] : 0);
      // How much 850 mb is in the mixed layer: all of it 150 m or more below its top, none 150 m above, blended between (the
      // top is a zone, not a line). (2026-10-26: a yes-or-no switch; 5 m of mixed-layer depth between two cells flipped the 850
      // mb dewpoint from 13.5 to 6.3 C and MLCAPE from 1,245 to 332 J/kg, the seams in the charts.)
      const inMixed = daytime ? ramp(depth - z850, -150, 150) : 0;
      const t850 = (profile850 + inMixed * Math.max(0, this.mixedTheta[k] - profile850)) * 0.85 ** KAPPA - 273.15;
      const mixed850Q = mixingRatio - p.mixedTopDryingShare * Math.max(0, mixingRatio - p.dryMixingRatio) * clamp(z850 / Math.max(1, depth), 0, 1);
      const moistReaches850 = ramp(terrain + moistDepth, 1350, 1700);
      cell.levels[850].temperature = t850; cell.levels[850].dewpoint = Math.min(t850 - 1, dewpointFromMixingRatio(inMixed * mixed850Q + (1 - inMixed) * (p.dryMixingRatio + (p.moisture850Share * this.moisture[k] - p.dryMixingRatio) * moistReaches850), 850) - 273.15);
      // A mixed layer grown up past 700 mb gives it its own temperature (a deep mixed layer is one
      // potential temperature through its depth; until 2026-10-20 700 mb kept the outer model's).
      const mixedTo700 = daytime && this.mixedDepth[k] >= height700 ? this.mixedTheta[k] * 0.7 ** KAPPA - 273.15 : -Infinity;
      // 700 mb humidity: the large-scale lower layer's (its moisture anomaly, moist where air has been rising and raining, dry
      // where it has sunk), dried further under the elevated mixed layer's desert air. (2026-10-26: a fixed dewpoint depression
      // of 12 + 14 x EML C, never under 12, median 20 at 7 pm in the warm sector, where 689 real May Plains soundings run 2.8 /
      // 11.6 / 25 C at p10 / 50 / 90: mid-levels were never moist, DCAPE high and alike for every storm, and wind with it.)
      const midRh = clamp(p.midRh + p.midRhPerGkg * (Number(outer.moistureGkg) || 0), p.midRhRange[0], p.midRhRange[1]) * (1 - p.emlMidDrying * this.eml[k]);
      // (Over dry ground the 700 mb air holds at most the surface air's vapour plus midDryAllowanceGkg, none of it under the elevated
      // mixed layer, whose air came up from a desert mixed layer. 2026-10-27: a 700 mb dewpoint of 11 C stood over a 27 F surface
      // on seed 31 day 3, holding 3.5 times the ground's vapour, and fed dozens of elevated storms.)
      const q700Most = mixingRatio + p.midDryAllowanceGkg * (1 - this.eml[k]);
      const dew700 = t => { const ln = Math.log(midRh) + 17.67 * t / (t + 243.5); return Math.min(t - 0.5, 243.5 * ln / (17.67 - ln), dewpointFromMixingRatio(q700Most, 700) - 273.15); };
      cell.levels[700].temperature = Math.max(t700, mixedTo700); cell.levels[700].dewpoint = dew700(cell.levels[700].temperature);
      // Air cannot stay cooler (in potential temperature) at 700 mb than at 850 mb: such a layer
      // overturns at once, and the two levels mix to the potential temperature they share, the heat
      // kept (convective adjustment). (2026-10-24: 850 mb carries the map's own warm-sector air and
      // 700 mb the large-scale layer's, less up to 6 K of lift cooling, and nothing stopped 700 mb
      // from falling past the dry adiabat: lapse rates of 10-13 C/km between them, and CAPE of 4,500-
      // 5,900 J/kg on seed 1000; docs/METEOROLOGIST-REVIEW-2026-10-24.md.)
      if (p.convectiveAdjustment) {
        const theta850 = (cell.levels[850].temperature + 273.15) / 0.85 ** KAPPA, theta700 = (cell.levels[700].temperature + 273.15) / 0.7 ** KAPPA;
        if (theta700 < theta850) {
          const shared = (theta850 + theta700) / 2, dew850 = cell.levels[850].dewpoint - cell.levels[850].temperature;
          cell.levels[850].temperature = shared * 0.85 ** KAPPA - 273.15; cell.levels[850].dewpoint = cell.levels[850].temperature + Math.min(-1, dew850);
          cell.levels[700].temperature = shared * 0.7 ** KAPPA - 273.15; cell.levels[700].dewpoint = dew700(cell.levels[700].temperature);
        }
        // Where 850 mb is saturated, or nearly (within moistAdjustmentK of its dewpoint), the layer's
        // limit is the moist adiabat: rising air warms by its condensing water, and a saturated layer
        // steeper than that overturns at once. The two levels meet halfway; 850 mb dries by what rains
        // out. (2026-10-24: held only to the dry adiabat, a near-saturated 850-700 mb layer stood at 9.6-10
        // C/km on seed 1000 day 3, where the moist adiabat is 5-6, and MLCAPE stayed at 4,700-5,900 J/kg;
        // docs/METEOROLOGIST-REVIEW-2026-10-24.md, second round.)
        const t850 = cell.levels[850].temperature, dew850 = cell.levels[850].dewpoint, moist700 = moistAdiabatTo(t850 + 273.15, 850, 700) - 273.15;
        // (Fading from all of it at moistAdjustmentK[0] of dewpoint spread to none at [1], and, where 850 mb is
        // inside the day's mixed layer, the ground cooling with it: that layer is one air. 2026-10-25: a
        // switch at 2 K left columns at 2.2-2.4 K untouched and striped the CAPE maps cell by cell, and
        // cooling 850 mb alone left 11.5-12.5 C/km between the ground and 850 mb; third review round.)
        const depression = t850 - dew850, share = 1 - ramp(depression, p.moistAdjustmentK[0], p.moistAdjustmentK[1]);
        if (share > 0 && cell.levels[700].temperature < moist700) {
          const gap = share * (moist700 - cell.levels[700].temperature);
          cell.levels[850].temperature = t850 - gap / 2; cell.levels[850].dewpoint = Math.min(dew850, cell.levels[850].temperature - depression);
          cell.levels[700].temperature += gap / 2; cell.levels[700].dewpoint = dew700(cell.levels[700].temperature);
          if (inMixed > 0) { const cooled = inMixed * gap / 2 * (cell.surface.pressure / 850) ** KAPPA * 9 / 5; cell.surface.temperature -= cooled; cell.surface.dewpoint = Math.min(cell.surface.dewpoint, cell.surface.temperature); }
        }
      }
      cell.levels[500].temperature = t500; cell.levels[250].temperature = t250;
      // 500 mb humidity from the same large-scale layer, a little drier aloft (rh500Share; 682 real soundings: 2.5 / 14.8 / 35.4 C
      // dewpoint depressions at p10 / 50 / 90; until 2026-10-26 the sounding painted 18-26 C).
      { const rh = clamp(p.midRh + p.midRhPerGkg * (Number(outer.moistureGkg) || 0), p.midRhRange[0], p.midRhRange[1]) * p.rh500Share, ln = Math.log(rh) + 17.67 * t500 / (t500 + 243.5); cell.levels[500].dewpoint = Math.min(t500 - 0.5, 243.5 * ln / (17.67 - ln)); }
      set(cell.levels[850], w850); set(cell.levels[700], this.windAt(outer, 700)); set(cell.levels[500], this.windAt(outer, 500)); set(cell.levels[250], this.windAt(outer, 250));
      cell.levels[500].heightDm = (5760 + f0 * (outer.midPsi - this.referenceMidPsi()) / GRAVITY) / 10;
      // 500 mb height tendency (dam per 12 h): falls mark large-scale ascent.
      if (this.previousMid && dt > 0) cell.levels[500].heightTendencyDm12h = f0 * (outer.midPsi - this.previousMid[k]) / GRAVITY / 10 / dt * 43200 / p.tempo;
      cell.features.airMassTemperatureF = kelvinToF(airTheta * (surfacePressure / 1000) ** KAPPA) - 6;
      // The air mass itself: its potential temperature without the standing warmth of the high
      // ground or the day's heating. This is the field fronts are found in.
      cell.features.airMassThetaK = airTheta - p.plateauWarmthK * this.plateau(terrain) - this.coldPool[k];
      cell.features.coldPoolK = this.coldPool[k];
      // The outer model's ascent here (K per hour of cooling; sinking negative) and what it has
      // done to the capping layer so far (K of cooling).
      cell.features.ascentCoolingKh = outer.ascentKh; cell.features.capLiftK = this.capLift[k];
      cell.features.emlInfluence = Math.min(1, this.eml[k] / p.lidFullShare); cell.features.lidThetaK = this.lidTheta[k]; cell.features.mixedLayerDepthM = depth;
      // The vapour at the mixed layer's top (g/kg), dried from above by mixedTopDryingShare: the sounding carries the layer's
      // moisture up to it instead of starting the lid's dry air at a fixed pressure inside a deep afternoon layer.
      cell.features.mixedTopMixingRatioGkg = mixingRatio - p.mixedTopDryingShare * Math.max(0, mixingRatio - p.dryMixingRatio);
      // The cap air is well mixed from its base to 700 mb, so its base is warmer than 700 mb by
      // the dry-adiabatic difference between the two pressures.
      cell.features.emlBaseExcessC = (t700 + 273.15) * ((780 / 700) ** KAPPA - 1) * 0.9;
      // How much this is warm, moist air that the boundary layer has not mixed out (0-1).
      cell.features.warmSector = ramp(this.moisture[k], 9, 13) * (1 - ramp(depth / moistDepth, 1.3, 1.9));
      // How hard the ground is heating the air now, against the most it does over dry ground (0-1).
      cell.features.surfaceHeating = daytime ? (p.heatingMoistWm2 + (p.heatingDryWm2 - p.heatingMoistWm2) * dryness) * (1 - p.wetGroundHeatingCut * this.wetGround[k]) * sunHere / p.heatingDryWm2 : 0;
      cell.features.moistLayerTopM = this.moistTop[k]; cell.features.wetGround = this.wetGround[k];
      // How much hotter than the air the ground's skin is (K; the heating's own, drySkinExcessK above), for the satellite's IR.
      cell.features.skinExcessK = daytime ? p.drySkinExcessK * dryness * (1 - this.wetGround[k]) * sunHere : 0;
      // Cloud (see stratusSpreadK): low from the air near the ground and at 850 mb, mid and high
      // from the large-scale ascent, high also from storms' anvils.
      {
        const spreadK = temperatureK - dewpointK, lclM = 125 * spreadK;
        // Night stratus (stratusDeckM): under the night-time jet the air below its nose is stirred
        // by the shear, all of it but the decoupled share, and so mixed to one vapour and one
        // potential temperature; where that layer (within the moist layer) reaches up past the
        // ground air's LCL, its top is saturated: the Gulf stratus that spreads north under the jet
        // overnight. The deck is the night's air: its top (deckTop) and base (deckLcl, the night
        // air's LCL) are kept from the night through the morning, when the sun first warms only a
        // shallow layer at the ground under it. The day's mixed layer then grows into it from below:
        // the cloud's base is the higher of the night's and, where the mixed layer has reached its
        // own LCL, that LCL (the deck lifts and thins), and it is gone once the mixed layer has grown
        // through its top. (2026-11-16: with the base at the ground air's LCL of the moment, every
        // deck was gone half an hour after sunrise; real Gulf stratus often lasts until 9-11 am.)
        if (!daytime) { this.deckTop[k] = Math.min(p.jetNoseM * (1 - decoupled), moistDepth); this.deckLcl[k] = lclM; }
        const deckBase = daytime ? Math.max(this.deckLcl[k], Math.min(this.mixedDepth[k], lclM)) : lclM;
        const deck = ramp(this.deckTop[k] - deckBase, 0, p.stratusDeckM), stratus = Math.max(ramp(spreadK, p.stratusSpreadK[0], p.stratusSpreadK[1]), deck);
        const cumulus = daytime ? p.cumulusShare * ramp(this.mixedDepth[k] - lclM, 0, 400) : 0;
        const t850c = cell.levels[850].temperature, d850c = cell.levels[850].dewpoint;
        const rh850 = Math.exp(17.67 * d850c / (d850c + 243.5) - 17.67 * t850c / (t850c + 243.5));
        const sundqvist = rh => (rh > p.cloudRh ? 1 - Math.sqrt(Math.max(0, 1 - rh) / (1 - p.cloudRh)) : 0);
        const humid850 = sundqvist(rh850);
        // (mid cloud also where 700 mb is humid, by the same scheme: until 2026-11-25 it came from the
        // ascent alone, and the 15% of cells with 700 mb over 80% at dawn had none)
        const t700c = cell.levels[700].temperature, d700c = cell.levels[700].dewpoint;
        const humid700 = sundqvist(Math.exp(17.67 * d700c / (d700c + 243.5) - 17.67 * t700c / (t700c + 243.5)));
        const ascent = outer.ascentKh ?? 0;
        this.cloudLow[k] = Math.max(stratus, cumulus, humid850);
        this.cloudMid[k] = Math.max(ramp(ascent, p.midAscentKh[0], p.midAscentKh[1]) * (1 - 0.5 * this.eml[k]), humid700);
        this.cloudHigh[k] = Math.max(this.anvil[k], 0.8 * ramp(ascent, p.highAscentKh[0], p.highAscentKh[1]));
        cell.features.cloudLow = this.cloudLow[k]; cell.features.cloudMid = this.cloudMid[k]; cell.features.cloudHigh = this.cloudHigh[k];
        // (the low cloud's two kinds, for the satellite to draw apart: the sheet - stratus from the
        // near-saturated air at the ground, stratocumulus where 850 mb is humid - and the day's
        // cumulus; cloudLow is the larger of them)
        cell.features.cloudStratus = Math.max(stratus, humid850); cell.features.cloudCumulus = cumulus;
        // (and the night deck's own share, base and top, m above sea level, for the satellite to draw it
        // where it is: a few hundred metres up, not through the whole moist layer)
        cell.features.cloudDeck = deck; cell.features.deckBaseM = terrain + deckBase; cell.features.deckTopM = terrain + this.deckTop[k];
        cell.features.cloudTotal = 1 - (1 - this.cloudLow[k]) * (1 - this.cloudMid[k]) * (1 - this.cloudHigh[k]);
      }
      if (p.diagnostics) updateCellDiagnostics(cell);
    });
    this.previousMid = Float64Array.from(outers, o => o.midPsi);
  }

  // Share of the mid-level wind mixed down to the ground by a mixed layer of this depth (m).
  momentumMixing(depth) { return this.params.momentumMixingShare * ramp(depth, 1800, 3000); }

  referenceMidPsi() { return this.midReference ??= this.outer(this.origin.x + this.nx * this.dx / 2, this.origin.y + this.ny * this.dx / 2).midPsi; }

  // Potential temperature of the mixed layer for the heat put in so far, and its depth.
  // Profile above ground: a night inversion in the lowest 300 m, the well-mixed air mass up
  // to airMassDepth, then stable air with potential temperature rising at lapseAbove.
  surfaceTheta(k, airTheta, column) {
    // The night's own inversion (how far the night cooled the air near the ground below its air
    // mass); before a night has been worked out, what a calm night would have left.
    const inversion = Math.max(0, airTheta - (this.nightTheta[k] > 0 ? this.nightTheta[k] : this.eveningTheta[k] - this.params.nightCoolingK * 0.8));
    const inversionHeat = 0.5 * 300 * inversion;            // K m needed to erode the night inversion
    // The mixed layer warms by the surface heating and, once it is growing into the stable air,
    // by the warmer air it entrains from above (entrainmentRatio of the surface heating).
    const heat = this.heat[k] * (this.heat[k] > inversionHeat ? 1 + this.params.entrainmentRatio : 1);
    if (heat <= inversionHeat) {
      const fraction = inversionHeat > 0 ? Math.sqrt(heat / inversionHeat) : 1;
      this.mixedDepth[k] = 300 * fraction;
      return this.mixedTheta[k] = airTheta - inversion * (1 - fraction);
    }
    // Then the whole air mass is mixed; extra heat warms it and deepens it into the stable air above, as far as the
    // profile lets it (columnProfile): the heat it takes is what the mixed layer's warmth stands above the profile's.
    const extra = heat - inversionHeat;
    let low = airTheta, high = airTheta + 40;
    for (let i = 0; i < 40; i++) { const mid = (low + high) / 2; if (mixingHeat(column, mid).heat < extra) low = mid; else high = mid; }
    const mixed = mixingHeat(column, low);
    this.mixedDepth[k] = mixed.depth; this.mixedTheta[k] = low;
    return low + 1;   // the air next to the ground is slightly superadiabatic
  }
}

// The column above the ground (potential temperature by height, m): the air mass's own to airMassDepth, rising at lapseAbove
// to the moist layer's top (zCap), a jump there (the capping inversion), then on to 700 mb's at height700, and 4 K per km
// above. Segments { from, to, theta, rate }.
function columnProfile(airTheta, airMassDepth, lapseAbove, zCap, jump, theta700, height700) {
  const topBelow = airTheta + lapseAbove * (zCap - airMassDepth), base = topBelow + jump;
  const rate = height700 > zCap ? Math.max(0.0005, (theta700 - base) / (height700 - zCap)) : lapseAbove;
  const at700 = base + rate * Math.max(0, height700 - zCap);
  return [{ from: 0, to: airMassDepth, theta: airTheta, rate: 0 }, { from: airMassDepth, to: zCap, theta: airTheta, rate: lapseAbove },
    { from: zCap, to: Math.max(zCap, height700), theta: base, rate }, { from: Math.max(zCap, height700), to: 20000, theta: at700, rate: 0.004 }];
}
// The profile's potential temperature about a height, averaged over 400 m: the inversion is a layer a few hundred m thick, not a
// step, and 850 mb read off a step jumped by up to 8 K between neighbouring cells (2026-10-26).
// Orthonormal cosine (DCT-II) basis of n points, row i = mode i: the eigenvectors of the n-point Laplacian with no flux
// through the ends, eigenvalue -(2 - 2 cos(pi i / n)) per cell squared.
function cosineBasis(n) {
  const basis = new Float64Array(n * n);
  for (let i = 0; i < n; i++) for (let x = 0; x < n; x++) basis[i * n + x] = Math.sqrt((i === 0 ? 1 : 2) / n) * Math.cos(Math.PI * i * (x + 0.5) / n);
  return basis;
}

function thetaNear(column, z) { let sum = 0; for (let i = -4; i <= 4; i++) sum += thetaAt(column, z + 50 * i); return sum / 9; }
// The profile's potential temperature at a height.
function thetaAt(column, z) {
  for (const s of column) if (z < s.to || s === column[column.length - 1]) return s.theta + s.rate * Math.max(0, Math.min(z, s.to) - s.from);
  return column[0].theta;
}
// The heat (K m) a mixed layer of potential temperature mixed has taken from the profile, and how deep it reaches: up to
// where the profile is first as warm.
function mixingHeat(column, mixed) {
  let heat = 0;
  for (const s of column) {
    if (s.theta >= mixed) return { heat, depth: s.from };
    const top = s.theta + s.rate * (s.to - s.from);
    if (top > mixed) { const d = (mixed - s.theta) / s.rate; return { heat: heat + (mixed - s.theta) * d - s.rate * d * d / 2, depth: s.from + d }; }
    heat += (mixed - s.theta) * (s.to - s.from) - s.rate * (s.to - s.from) ** 2 / 2;
  }
  return { heat, depth: column[column.length - 1].to };
}

// The larger of a and b, rounded off over about `width` where they meet.
const softMax = (a, b, width) => (a + b + Math.sqrt((a - b) ** 2 + width * width)) / 2;

// Saturation mixing ratio (g/kg) at a temperature (K) and pressure (hPa).
function mixingRatioAt(temperatureK, pressure) {
  const t = temperatureK - 273.15, e = 6.112 * Math.exp(17.67 * t / (t + 243.5));
  return 622 * e / Math.max(1, pressure - e);
}

// Wet-bulb temperature (K) of air at temperatureK with dewpointK: where the heat evaporation
// takes, cp (T - Tw), equals the latent heat of the vapour it adds, L (qs(Tw) - q). Newton steps.
function wetBulbK(temperatureK, dewpointK, pressure) {
  const q = mixingRatioAt(dewpointK, pressure) / 1000;
  let tw = dewpointK + (temperatureK - dewpointK) / 3;
  for (let i = 0; i < 4; i++) {
    const qs = mixingRatioAt(tw, pressure) / 1000, f = 1005 * (temperatureK - tw) - LATENT_HEAT * (qs - q);
    const slope = -1005 - LATENT_HEAT * qs * LATENT_HEAT / (461.5 * tw * tw);
    tw -= f / slope;
  }
  return clamp(tw, dewpointK, temperatureK);
}

// Dewpoint (K) for a mixing ratio (g/kg) at a pressure (hPa).
function dewpointFromMixingRatio(mixingRatio, pressure) {
  const e = pressure * (mixingRatio / 1000) / (0.622 + mixingRatio / 1000);
  const ln = Math.log(Math.max(0.05, e) / 6.112);
  return 243.5 * ln / (17.67 - ln) + 273.15;
}
