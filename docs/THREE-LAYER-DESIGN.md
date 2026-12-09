# Three-layer large-scale model: design

Status (2026-12-08): proposed, not started. Needs the owner's approval for the scope, the open decisions at the end,
and the new world it needs when deployed (`STATE_VERSION`).

## Why

The large-scale model (`js/atmosphere/QuasiGeostrophicModel.js`) has two layers, about 250 mb and 750 mb. The regional
layer (`RegionalAtmosphere.windAt`) builds every level's wind from them:

- below 750 mb, the lower layer's disturbance wind, the same at every level;
- from 750 to 250 mb, a straight line between the two layers.

The hodograph above 750 mb is therefore always one straight line. Curvature comes only from the regional layer's own
low-level winds (heat low, lee trough, the regional cyclone, the night jet), and those stop at 700 mb. On outbreak
days the result (2026-12-07, live days 12/06-12/07 and seeds 1-4 x 5 days) is:

| Warm sector, 21Z/00Z | Engine | Real big Plains days |
|---|---|---|
| 0-1 km helicity, median | 320-440 on outbreak days, 164 overall | about 150-300 |
| 1-3 km helicity | -15 to +7 on outbreak days, about 55 overall | about 100-150 |
| 0-3 km / 0-1 km helicity | 1.0-1.2 | about 1.5 |
| Turning 850 to 500 mb | 15-25 degrees on outbreak days | 30-60 degrees |

Two cheaper fixes were tried first (2026-12-07/08, branch `engine/cap-and-veering`, not committed):

1. The thermal wind of the 1000-750 mb layer added to the low-level winds (`columnWindShare`). Consistent with the
   ground pressure the model already had, and it cut the extreme 0-1 km helicity by 20-40%, but the hodograph turned
   less, not more: the outer model's warmth ahead of a trough is to the east, so its thermal wind is southerly.
2. Steering by the upper wind's part across the low-level flow (`crossShare`). The 500 mb wind backed from 222 to 246
   degrees and the ratio rose to 1.4, but 1-3 km helicity did not grow, supercell time fell from 51% to 40% and tornado
   days from 91% to 76%.

Both point at the same limit: two layers give one vertical structure for every weather system. A third layer gives a
second one, which is what lets the lower troposphere carry its own temperature contrast (warm advection under the jet,
fronts) and the hodograph curve through 850-500 mb.

## Goals

1. Curved hodographs from the physics: veering through 850-500 mb where warm air is carried north, backing where cold
   air is, the jet's shear aloft. No painted profiles, no rules keyed on labels (AGENTS.md).
2. **The climate stays the original one.** The true target is the regression suite's values as they were before
   2026-12-07 (baseline below), not SPC's figures: each measure back within its tolerance of the original value.
3. One model throughout: steering, the regional layer, the outlooks, the synoptic pages and the game feed read the
   new layers through the same functions they use now.

## Baseline (the values to keep)

Regression suite, 8 seeds x 10 days, `main` at 3614275 (2026-12-07), `REG_OUT=<scratch> node tools/regression/run.mjs
base`. The full scorecard is kept as `docs/three-layer/baseline-scorecard-2026-12-07.txt`. The measures that moved most
in the cheaper batch, and so are the ones to watch:

| Measure | Original | Cap fix + column wind | + cross steering |
|---|---|---|---|
| Tornadoes a day | 19.5 | 11.1 | 9.24 |
| EF2+ tornadoes a day | 3.99 | 1.89 | 1.38 |
| Days with a tornado | 91.3% | 86.3% | 76.3% |
| Days with 30+ tornadoes | 22.5% | 8.75% | 7.50% |
| MDT+HIGH days | 30.0% | 21.3% | 18.8% |
| Storm time as supercell | 51.1% | 48.6% | 39.5% |
| Storm time as line | 20.7% | 22.8% | 28.2% |
| Tornadoes 8 pm-7 am CDT | 43.7% | 42.1% | 37.9% |
| Peak active storms, median | 39 | 36 | 36 |

The cap fix (lid air entering along its 700 mb back-trajectory, its warmth taken upstream and carried with it) is kept:
it is a physics fix, and the climate it moved is to be won back through the large-scale model (see Calibration), not by
taking the cap away again. The column wind is dropped (the third layer replaces it); cross steering stays off.

## The model

### Layers

Three layers centred near 250, 500 and 800 mb, with interfaces near 375 and 650 mb (the existing level names stay:
`upper` is layer 1, a new `middle` is layer 2, `lower` is layer 3).

    q1 = lap(psi1) + F1  (psi2 - psi1)
    q2 = lap(psi2) + F2u (psi1 - psi2) + F2l (psi3 - psi2)
    q3 = lap(psi3) + F3  (psi2 - psi3)

    dq_i/dt + U_i dq_i/dx + J(psi_i, q_i) + Qy_i dpsi_i/dx = thermal relaxation (each interface) + drag (layer 3)
                                                             + damping + latent heat (as now)
    Qy_1 = beta - U1'' + F1 (U1 - U2)
    Qy_2 = beta - U2'' - F2u (U1 - U2) + F2l (U2 - U3)
    Qy_3 = beta - U3'' - F3 (U2 - U3)

The F terms are f0^2 / (g' H): each interface's stability over each layer's depth.

### Inversion

The coupling matrix

    M = [[ F1,  -F1,        0  ],
         [-F2u,  F2u + F2l, -F2l],
         [ 0,   -F3,         F3 ]]

has eigenvalues 0 (the barotropic mode), lambda1 and lambda2 (the two baroclinic modes). Project q onto the modes,
solve `(lap - lambda_m) phi_m = q_m` with the existing `solve(rhs, lambda)` for each, and transform back. That is three
Helmholtz solves a step instead of two (about 1.5x the model's cost; it is a small share of a world step).

### Matching the old model

The settings are not chosen freely. They are fixed so the first baroclinic mode is the old model's:

- `lambda1 = 2 / Ld^2` with `deformationRadiusKm` 400, as now: the same system size and spacing.
- The mean winds' barotropic part and their first-mode shear equal the old `upperWindMs`, `lowerWindMs`, `jetMs`
  and `jetShearMs` projections: the same travelling speed and growth.
- New settings only for the second mode:
  - `secondRadiusKm` (about 150-200 km): the size of its structures.
  - `lowShearMs`: the mean wind's second-mode shear, which is the lower troposphere's own north-south temperature
    contrast. It drives the warm-advection veering below 500 mb.

**Reduction test (gate 0):** with `lowShearMs` 0 and the second mode damped, the three-layer model must reproduce the
two-layer one's statistics within tolerance (fingerprint below). This proves the old climate is still there before
anything new is added.

### Moisture and latent heat

- Moisture moves to layer 3, which is the air that actually condenses in warm sectors.
- The latent heat thickens both interfaces with a profile peaking in the middle troposphere (`latentHeatProfile`,
  about 0.6 lower and 0.4 upper). Its first-mode share equals the old model's single-interface heating, so lows deepen as
  they do now. The second-mode remainder is new: it is what puts more warmth into the 650-375 mb layer over a deep
  storm system.

### Air near the ground

`surfaceTheta` and `surfaceMoisture` stay as they are, carried by layer 3's flow.

Phase 5 (optional, owner's decision) makes `surfaceTheta` an active lower boundary in layer 3's potential vorticity
(the Eady edge term): fronts then feed back into the low-level winds. It is a large change in its own right and gets
its own gate.

### Vertical motion

`accumulateAscent` is done per interface: ascent at 650 mb and at 375 mb. The regional layer takes:

- the 700 mb cap's lift from the lower interface (today it takes the single interface's, scaled by `capLiftRatio`);
- the mid-level lift (moisture top, large-scale rain) from both.

## The regional layer

- `windAt(outer, p)`:
  - From the ground to 800 mb: layer 3's wind plus the thermal wind of the air below it, which comes from `surfaceTheta`'s gradient
    and replaces the column wind.
  - From 800 to 250 mb: a quadratic in ln p through the three layers. This is what makes the hodograph curve.
- `outer()` returns two layer temperatures:
  - `lowerLayerK` (800-500 mb) for 850/700 mb and the air masses;
  - `upperLayerK` (500-250 mb) for 300/250 mb;
  - their mean for 500 mb.

  `temperatureShare` and `referenceLayerK` are refitted so each level's temperature keeps its old distribution, while
  the gradients between levels follow the new layers.
- Ground pressure (`balancedPressureHpa`) follows layer 3 plus the column below it, in balance with the low-level wind
  by construction.
- The regional additions (heat low, lee trough, regional cyclone, dome, night jet) stay as they are. They describe the
  near-ground air, which the new layer does not.

## Everything else that reads the model

| Reader | Change |
|---|---|
| `RegionSteering` | `lowerWind` becomes the 750 mb wind (from layers 2-3), `midWind` layer 2's, `upperWind` layer 1's; support recalibrated so each category's share of days matches the original (Calibration) |
| `spinUpCache.node.js` | cache key includes the layer count; cached spin-ups rebuilt |
| `ensemblePerturbation.js` | perturbs all three layers' PV, scaled per mode as now per layer |
| `SynopticRuntime`, synoptic pages | 500 mb height from layer 2 directly (was the two layers' mean); 850 mb wind from layer 3 |
| `WeatherAuthorityRuntime` | saves three layers; `STATE_VERSION` 2 -> 3, a new world |
| `DayReviewRecorder`, `tools/admin` | read through `fieldsAt`, which keeps its names and adds `middleWind` |
| Tests | `quasi-geostrophic-model`, `regional-atmosphere`, `engine-ground`, `boundary-analysis`, `atmosphere-world`, `ensemble-perturbation` updated; `radar-simulator`'s seed rechecked (it is scene-fragile: seeds 2 and 5 fail on the original engine too) |

## Measuring

Two new tools, kept in the repo:

1. **`tools/engine/outer-fingerprint.mjs`.** The large-scale model alone, 120 model days, about 2 minutes, no storms.
   It measures:
   - how often systems pass a point, and how fast they travel;
   - the 500 mb height spread;
   - the spread of near-ground lows, and how deep the deepest go;
   - how often upper lows cut off;
   - how much air rises and where;
   - wind speeds at the jet's core;
   - how often troughs tilt negatively.

   Gates 0 and 1 compare it with the two-layer model's.
2. **`tools/regression/warm-sector.mjs`** (from the 2026-12-07 diagnostics). Warm-sector 0-1 and 0-3 km helicity, the
   1-3 km remainder, turning 850-500 mb, 500 mb direction, the cap and storm counts at 18, 21 and 00Z, per seed and day.
   It is the measure of goal 1.

## Calibration: back to the original climate

The large-scale settings that set activity, in the order to try them (each is physics or the world's chosen climate,
none paints the outcome):

1. **Steering support** (`wantedLow`/`wantedHigh`, `liftShare`, the caps): the new layers change what the support
   reads, so it is refitted first. The share of days in each category is matched to the original, using the same 80
   days.
2. **`jetShearMs`**: stronger systems, more lift and wind aloft. Owner precedent: 2026-11-18 accepted stronger systems
   for realistic anvil winds.
3. **`lowShearMs`**: the second mode's low-level contrast. More of it gives more vigorous warm-sector ascent and
   moisture return under the cap, the classic loaded-gun day.
4. **`latentHeatShare` / `latentHeatProfile`**: deeper lows.

Each try is one regression run (about 25 minutes in the cloud, 7 locally) plus the warm-sector tool. A try is kept only
if it moves the activity measures back toward the original values and leaves the helicity measures improved.
Stop when every measure is within tolerance of its original value.

## Gates

| Gate | What | Pass |
|---|---|---|
| 0 | Reduction test: three layers, second mode off | Fingerprint within tolerance of the two-layer model's; `quasi-geostrophic-model` tests pass |
| 1 | Second mode on (`lowShearMs`, latent heat profile) | Fingerprint within tolerance (systems' size, speed and strength unchanged); 850-500 mb thermal wind veers in warm advection |
| 2 | Regional layer and readers mapped | Scenario tests pass (`atmosphere-world`, `region-steering`, `regional-atmosphere`, `thermodynamics-cap-evolution`, `wide-region`, `radar-simulator`); warm-sector tool: 1-3 km helicity median at least 80 and ratio at least 1.3 on outbreak days, 0-1 km not above the original |
| 3 | Calibration | Regression suite: every measure within tolerance of the **original** baseline |
| 4 | Forecast and outlooks | Forecast check (~25 min) and outlook refit (~80 min); meteorologist review of a week of days |
| 5 | (optional) Active surface temperature | Gates 1-3 again |
| 6 | Deploy | Owner's approval; `STATE_VERSION` 3; the old world's saved days kept (`days.bin` survives a new world) |

## Work plan

| Phase | Work | Estimate |
|---|---|---|
| 0 | Fingerprint tool, baseline fingerprint, warm-sector tool in the repo | half a day |
| 1 | Three-layer model, inversion, mode matching, reduction test | 1-1.5 days |
| 2 | Second mode, moisture and latent heat, per-interface ascent | 1 day |
| 3 | Regional layer, steering, readers, tests | 1-2 days |
| 4 | Calibration to the original climate | 1-2 days (6-10 regression runs) |
| 5 | Optional active surface temperature | 1-2 days |
| 6 | Outlook refit, review, deploy | half a day |

## Decisions for the owner

1. **Approve the new world.** Deploying means `STATE_VERSION` 3; saved days are kept, but the world restarts.
2. **Phase 5:** fronts feeding back into the large-scale flow. More realistic fronts and warm sectors, but a second
   climate shift to calibrate away. Recommended later, not now.
3. **Tolerance:** "back to the original values" means each regression measure within the suite's own tolerance of
   its original value. The SPC-target columns stop being the goal for this work.
4. **The cap fix stays** (it is physics) and its climate effect is won back through Calibration. The alternative is to
   drop it and keep the old warm sector's near-zero cap on outbreak days.
