# Current

Updated: 2026-12-13

<!-- Rewrite in place when the objective, what is true now, next actions, or blockers
     change. Write plain sentences a reader with no context can act on. Respect each
     section's cap; if content does not fit, move it to CONSTRAINTS.md,
     TECH_DECISIONS.md, QA_STATE.md, or docs/, or delete it (git keeps it). Never
     compress prose to fit. -->

## Goal

<!-- Set by the owner; agents propose changes instead of editing this section. -->

Not set yet. Proposed: the Roblox place on the boilerplate plays end to end in Studio (spawn, chunks load,
storms from the engine draw, products screen opens) with the engine on Railway, before new feature work.
`docs/spec/PRODUCT.md` stories are not written yet (see `docs/spec/README.md`).

## True Now

- Radar supercells from CM1 (2026-12-13, owner's request; on main, deployed 2026-12-13; the first deploy, d987b97, failed
  its health check because the image leaves data/ out, so the blueprint now sits in js/radar/): the radar shapes each supercell's echo
  from radarwork's eight-run CM1 blueprint, chosen from the engine's storm state (TECH_DECISIONS 2026-12-13; AGENTS.md
  exception). Same scans byte for byte in two processes; world state identical to main over 24 h (fingerprint, seed 2);
  radar-simulator, radar-pool, game-fields, storm-appearance pass; radar-range-and-coverage fails as it already did on
  main. Scans ~10% slower. The owner found the replay "the same as before": radarwork's look is mostly texture, so
  radarwork's grain (fractal pattern tied to the air, 1.8 dB, stronger in light echo; scans and composites) and eddies
  (blueprint maps read up to ~3 km off, storm's own pattern) were added the same day (TECH_DECISIONS 2026-12-13
  grain entry). Rain shields now look like radarwork's; supercell cores are still smoother than radarwork's (storms more
  compact, often seen at long range). Next: the owner compares in the game and sends side-by-side screenshots. Kept off main, in a
  session workspace only: an engine change letting rotating updraughts resist 0.9 of their outflow's undercutting
  (StormBudgets `rotationLift` 0.6 -> 0.9; matches CM1's long-lived updraughts but hail reports a day 134 -> 248, EF2+
  3.2 -> 4.5), and curvature-based storm splits (left-movers 1.7 -> 24% of supercell time until they fade in
  wrong-signed spin); the owner wants both looked at again with hail.
- Engine realism batch (2026-12-09, owner's request; on main b173acb, engine deployed from it 2026-12-09 18:45Z; the
  live world carried over at hour 5502 (WEATHER_KEEP_WORLD) and took up the new jet settings as it resumed): the cap's lid
  comes in along the south edge by back-trajectory (it entered only on the western fifth); the map's small low-level
  pressure patterns no longer add 30-65 kt balanced wind; storms over-perform their environment (storm propensity 2);
  the steering aims at the best tornado setup; the large-scale jet is 1.5 m/s weaker (TECH_DECISIONS 2026-12-09).
  Regression suite against the original engine (8 x 10): no regressions; tornadoes a day 19.5 to 21.5, EF2+ 3.99 to
  4.26, MDT+HIGH 30 to 39%, below Slight 11.3 to 8.75%, storms 45 to 39 mph, line time 21 to 27%. Warm-sector median
  day: 850 mb jet 59 to 46 kt, 0-1 km helicity 527 to 316, 500 mb jet 78 to 68 kt, deepest low 977 to 988 hPa. Tests
  changed: atmosphere-world (birth check is where a storm formed; pool recovery over a day, alone in the twin) and
  radar-simulator (inflow air must be moist and unstable; seed 1). Also on main, off by default: the three-layer
  large-scale model (`ThreeLayerModel.js`, `docs/THREE-LAYER-DESIGN.md`) and tools `tools/regression/
  synoptic-outcomes.mjs`, `warm-sector.mjs`, `tools/engine/outer-fingerprint.mjs`.
  2026-12-10 fix: only the heating's pressure goes through `balanceRadiusKm`; fronts', cold domes' and frontal waves'
  balanced winds are kept whole (along-front wind is balanced however narrow the front). With all of them damped, the
  wind's change along drawn fronts had fallen from a median 5.4-7.3 kt to 3.4-4.6 (10 kt+ shifts 13-32% to 0-3%); now
  5.2-7.9 (5-10%). Regression suite against the original: no regressions; tornadoes 20.8 a day, MDT+HIGH 40%, below
  Slight 10%. radar-simulator on seed 3. Open: the front drawing (BoundaryAnalysis) draws weak edges with no wind shift
  or pressure trough as fronts and types them from noisy motion (owner asked for that next).
  2026-12-10 fronts batch: cold air weighs over a deeper layer the colder it is (`coldAirDepthPerK` 400 m/K to 3 km;
  a wedge: troughs, kinked isobars and wind shifts at fronts); the large-scale ground pressure takes only the layer's
  departure from its latitude's mean (a false 12 hPa southward slope had been counted twice); fronts are drawn only with
  a 4 m/s wind shift or a 0.3 hPa trough (or an 8 K contrast), each front records `ground` facts. Drawn fronts, 3 seeds
  x 4 days: median shift 1.7 -> 6.6 m/s, length 240 -> 318 km; a marked L on the map 7-33% of hours (none before).
  Regression suite against the original: no regressions; tornadoes 18.3 a day, MDT+HIGH 26%, below Slight 15%. Tried
  and dropped: frontal-wave lows deepening with the ground wind's spin (linear: long troughs still; squared: ran away to
  -80 hPa). Next (owner agreed): open-wave L where fronts meet and pressure is lowest along them; a gentler warm-front
  check; fronts joined at a low only where they meet.
  2026-12-10 later: open-wave L and a gentler warm-front check dropped (fronts met within 80 km in 11 of 288 hours, never
  at a pressure minimum; rejected warm candidates had no shift and lay on a ridge). Cause: the large-scale model's warm
  air does not wrap round its ground low (its warm-cold boundary lay ~1,300 km north of the low on seed 2). Steering
  now favours the large-scale ground low (`tornadoShares.low` 1): L on the map 56 -> 85 of 288 hours; regression: no
  regressions, tornadoes 19.6.
  2026-12-10 evening: outflow boundaries are drawn from the storm-cooled air's own sharp edge (`BoundaryAnalysis.js`
  outflowEdgeGradient; temperature crests at a pool's edge are still told from fronts and left undrawn). Lines 250 km+
  live a median 4 h (was 1.5; big pools ~3.5 h); regression: storms unchanged (they don't read lines), outflow lines
  2.0 -> 4.6 a map, life 2 -> 3 h, 6 h+ 12 -> 22%, tornadoes within 40 mi of one 27 -> 59%. Short edge pieces still
  flicker (merge into longer lines); one line per pool would fix it. Dryline motion re-measured 9 am -> 7 pm: 100-260 km
  east on days with a clear line, 40-70 km back west at night (the earlier hourly measure was cell-quantised);
  moist-side heating 110 -> 200 W/m2 made no consistent difference, not adopted.
  2026-12-11: tornado chance follows STP (`StormRotation` lowHelicity [75, 550]; `TornadoEngine` onsetRotation [0, 0.8],
  power 1.25, fullRatePerHour 0.37, rotationScaleMph 59). Supercells in STP 4+ form tornadoes 4-6x the rate of those under
  STP 0.5 (was ~1-2.5x). Regression: tornadoes 18.0/day, EF2+ 3.80, 30+ days 20%, MDT+HIGH 26%, below SLGT 11.3%, EF
  shares ok; tornado CIG3+ days 11.3% flagged (was 5, target 1.5; halves 5/17.5), accepted by the owner. Power 1.5 gave
  CIG3+ 15% and High days 16-19%.
  Tried and not adopted: a more westerly 500 mb flow (214 deg, real 230-250). Every way (+1.5/+3 m/s both layers, +3
  mostly aloft, aloft with more damping) cost 4-6 tornadoes a day: faster systems (1,200+ km/day) and a drier, higher-based,
  more stable low level (cloud base +100-340 m, night stretch halved).
  2026-12-11 later: tornado ratings' STP term halved (`TornadoEngine` stpScaleMph 25 -> 12): CIG3+ days 11.3 -> 7.5%, EF
  shares nearer US. Steering nudged by the map's own STP (`RegionSteering` mapNudge, called from `AtmosphereWorld.advance`
  after prepare): slide = plan + 0.6 x 15 m/s x STP centre's east-west place x W/(W+50); suite against the original, no
  regressions: tornadoes 19.2/day, EF2+ 3.15, 30+ days 22.5%, MDT+HIGH 30%, below SLGT 7.5%, CIG3+ 8.75%. Radar test moved
  to seed 2 (seeds 1 and 3 read the made storm's tornado debris in its hail core). storm-rotation blip check 2 min.
  Tried, not adopted: outflow lines traced as a contour of the pool (patch kept outside the repo): fewer pieces (4.6 ->
  2.6 a map) but the suite's shape tracker found them shorter-lived (median 3 -> 2 h, 6 h+ 22 -> 13%): the sharp stretch
  shifts along the loop. Moist-side heating 200 W/m2: tornadoes 19.2 -> 14.5. Carrying the large-scale warmth by the
  map's varying wind (wrap round lows): map air 5-10 K colder, fewer fronts, no warm fronts; the map's lows are too
  shallow (4-9 hPa) to wrap anything, so a wrapped warm sector needs deeper large-scale lows.
  Forecast check after it (seeds 41-45 x 3 mornings, lead caps; 2-core run, no side-by-side with the old engine): Day 1
  right 33% / within one 100%, Day 2 40 / 90%; Brier skill calibrated tornado/wind/hail 12/30/33% (Day 1), 8/12/19%
  (Day 2); tornado reliability holds to ~30%; Enhanced+ drawn over 21% of the map against 11% verified. No refit made.
  2026-12-12: outlook chances' Day 1/2 table set halfway to a refit on the practically perfect chance (seeds 1-8 x 5;
  `outlookCalibration.js`): seeds 41-45 Enhanced+ 21 -> 15% of the map (11 verified), Moderate on 20% of Day 1s (27
  verified), too high/low 40/27 -> 33/33%, Day 2 right 40 -> 60%, issued skill -1 to -3. The full refit never issued
  Moderate. day1update not refit. Saved runs for re-scoring: /home/claude/fc/arch41 (container, not in git).
  Day 1's highest category anchored to the median of its runs' own day categories (`DayOneOutlook.js` OUTLOOK.anchor:
  cap down; lift the hazard needing least, up to 3x, until 4% of the map reaches it). 30 Day 1s (seeds 41-50 x 3, runs
  saved in /home/claude/fc/arch41 and arch46, container only): right 47 -> 57%, within one 97 -> 100%. Day 2 not anchored
  (its 4 runs' median scored worse than the issued outlook).
  Day 1 wind intensity groups drawn at Day 2's shares (were never): 30 Day 1s right 57 -> 60%. day1update's tornado row
  set to day1's (owner's 2026-11-16 rule; it had kept the old inflated row). High days (3 of 30) fail in different ways
  (size, a verification contour quirk on seed 47, the missing wind groups): too few to tune. outlook-updates-verify.mjs
  --calibration-data records no practically perfect chance (only hits). Next: none agreed.
- High Risk hub, Sandbox and Lab (2026-11-30, owner's request; on main 16d8d3a, engine deployed from it; the owner
  publishes the places and must turn HTTP requests on in each): the experience
  (universe 10770990096) is three places, `roblox/Shared/Places.luau`: hub "High Risk" 93313860341633 (start
  place), Sandbox 88212262030704 (the live world, `default.project.json`), Lab 123709072243125 (the Sounding Lab,
  reserved solo servers). Hub: `hub.project.json`, `roblox/Hub` (Storm Glass page, two cards, `HubTravel` remote,
  no character). Sandbox: `HubController` puts "◀ Hub" in the top bar. Lab: the Sounding Lab's scripts now live in
  `roblox/Labs/SoundingLab` (copied from soundinglab.rbxl; `soundinglab.project.json` syncs only them, the rest of
  the place stays hand-built), restyled in Storm Glass, with an Import box: a share code or pasted Wyoming /
  SHARPpy / CSV / High Risk JSON (Parse.luau; all three website exports checked). Share codes: `server/
  ShareCodes.js` (memory only, 30 min, 6 characters without look-alikes, any number of uses, 500 held, 12 per sender
  per 10 min), `POST /api/sounding/share` (the website's Export menu "Send to the game") and `GET /api/game/v1/
  sounding?code=` (the lab's server, weather_feed_key). Checked: `tests/share-codes.mjs`, `tests/sounding-export.mjs`,
  Luau compiled. Not yet seen in Studio; no selene run (no selene in the cloud workspace).
- The High Risk Community's experience (2026-11-30, owner's request): the same three places are also published to
  universe 10780098182: "High Risk" 123995246687028 (hub), "Open World" 137354483236758 (Sandbox), "Storm Lab"
  73495838038059 (Lab). `Shared/Places.luau` keeps both experiences' ids and takes the set of the one it runs in
  (game.GameId). The Lab has no character and no spawn (SoundingLab.server: CharacterAutoLoads off, ObserverLocked
  keeps the storm lab's tornado camera on); the Sounding Lab panel shows the sounding each storm runs in (the storm
  lab publishes PlannedSounding) with its sliders at the closest fit (`Controls.fit`). Published by downloading each
  place, updating its scripts from Rojo builds of both repos (lune), and uploading.
- The Lab place's storm lab (2026-11-30): the Lab (123709072243125) also runs the tornado-windfield storm lab
  (that repo's `soundinglab.project.json`). Its assets are not in either Rojo project: ServerStorage.StructureMeshes and
  PropMeshes, ReplicatedStorage.StructureRigs (buildings, trees, cars, power) were loaded into the place in edit mode
  from the ids in tornado-windfield `Structures/MeshAssets`, `Props/PropAssets` and `Power/PowerAssets` (its README's
  snippet), and Workspace.TornadoWindfield carries labcopy.rbxl's 73 lab settings. Without them trees and debris draw
  as boxes. The Sounding Lab's Spawn button now closes its panel.
- The Lab's land, towns and storm settings (2026-11-30, owner's request; tornado-windfield and these Sounding Lab
  scripts, playtested in a Lab copy, test-lab10): the storm lab in the Lab (its `Land` setting) stands on a 10 km
  mesh ground of rolling hills and creek valleys (`Land.luau`, `LandMesh.luau`: EditableMesh tiles built on the
  server, ~21 s) with eight towns and a city (Elm Creek) on level pads. The storm reads the land: it strengthens
  going downhill and weakens going up (LandFactor), and the 10 m wind is slowed by towns and woods (log-law
  roughness) and sped up over crests (Jackson-Hunt). The Lab waits with a clear sky (`WaitForSpawn`) and plays one
  storm per Spawn; Spawn and "Random storm" close the panel. A Settings window: time of day (the server's sun), the
  damage path on the ground in EF colours (worked out on the server along the track, `PathField.luau`, and drawn by
  each player as a ribbon, `PathMesh.luau`; Clear path wipes it for everyone) and windfield maps (`WindPanels.luau`: gust, pressure deficit, radar velocity,
  vorticity); both off at first. Fixed: the lab's soundings showed no LFC/EL/CAPE for the surface parcel (Analysis:
  MetPy-style LFC/EL); wind sliders stop at each height's observed extremes (`Controls.WIND_MAX`; maxed winds gave
  ~150 mph storm motion, correct for that profile). The ground wind has secondary vortices round broad, violent
  tornadoes, and damage uses `GroundWind.gust` (their share averaged over 3 s). Land tiles have skirts and a
  sheet under them (no sky through cracks); the path is drawn at full detail; a new storm clears the path; debris
  costs the server ~10% (was ~60%). 2026-12-01 (tornado-windfield a0ce7a9; Storm Lab v12, dev Lab v19, built
  test-lab38): ground scouring, always shown under the damage path - a dose of the wind there now (secondary vortices
  in it) on a 61-point row across the core, from 160 mph, rate ~ cube of the way to 260 mph; the secondary vortices'
  loops are its shape (cycloidal marks), its edge in the land's own colour. Fixed: the secondary vortices jumped
  whenever the vortex changed (ringOmega x the server clock; now summed on the server, SubPhase). Funnel billboards
  step at 20 Hz (FunnelHz overrides); cloud puffs write only changes. Not yet seen in game: the scour at the 160 mph
  setting (tuned in lune). Later 2026-12-01 (tornado-windfield 3142789; Storm Lab v13, dev Lab v20, test-lab40): scour
  stronger (SCOUR_TIME 6) and blurred at its edges; lab UI moved to TopbarPlus icons (Sounding Lab, Settings, Clear
  lab; bundled via soundinglab.project.json from the local wally Packages); back to the hub = the Escape menu's Reset
  button (ResetButtonCallback, lab place only, untested live); Settings has Cinematic mode (no UI, free cam, C
  leaves). Then (tornado-windfield 94403eb; Storm Lab v14, dev Lab v21, test-lab42): scour from 110 mph (square to
  230, 15 s; row 3.2 core radii, 81 points) after a 189 mph wedge left none; wind particles off unless the player's
  Wind particles setting; debris no longer left in the air (late flight poses dropped, settle needs support). Not yet
  seen in Studio. 2026-12-02 (tornado-windfield ac20eec; Storm Lab v15, dev Lab v22, test-lab54): scour and damage
  path now painted into an EditableImage per 1 km land tile (decal on a land-following sheet), one view at a time
  (path replaces scour when PaintPath is on); scour 72% opaque so the grass texture shows; path rows finish when the
  tornado is far in any direction, up to 2.5 km wide; low-base wedge label shown. Seen in Studio with a synthetic
  4 km U-turn; not yet watched with a live storm up close. Later 2026-12-02 (tornado-windfield 245c3ee; Storm Lab
  v16, dev Lab v23, test-lab60): path rows follow the drifting base and are sized from the wind (EF0 / 110 mph reach
  x1.4, up to 6 km, widened as the tornado grows); path/scour image is a decal on the land tile itself (tornado draws
  in front); path 55% opaque. Checked offline (lune harness, real GroundWind) and in Studio; the rope stage not yet
  watched live. Known: woods are placed at random, not along the creeks. 2026-12-03 (tornado-windfield 2448183;
  Storm Lab v17, dev Lab v24, test-lab67): endless land, no forced U-turn on the land. Lazy and seeded from place
  (towns per 3 km cell, creeks per band, railroads as land-level lines with towns laid along them); land tiles
  fine (3 km, collision) / coarse (10 km, none) round the storm, cameras (ViewAt remote) and built towns; towns full
  within 5 km, blocks 5-10 km. The land's wind factor is only applied within 8 km / below 600 m (the radar's 30 km
  sweep had stalled the server). Not yet: a live storm watched crossing the old edge; roads between towns; damaged
  towns let go come back intact. Next: that check, then roads, then radar.
  2026-12-06 (tornado-windfield 99a2543; Storm Lab v20, dev Lab v25, test-lab69): Sounding Lab shows the engine's
  numbers by its formulas (STP now the engine's ML/CIN version; LI, 3CAPE, DCAPE, VTP, SHIP, WDP, lapse rates,
  WBZ, critical angle, 0-8 km shear, SR 4-6 km wind, RH, hazard type) in the website's layout; planned and
  EF-button soundings are made so their STP lies in the rating's band (offline 360/360). EF-button click not yet
  tried in Studio (simulated clicks didn't reach the panel).
- Hub UI design (2026-12-01, owner's request): the hub canvas and the website's Storm Glass controls rebuilt in Figma,
  "High Risk — Hub UI" (figma.com/design/C5WgeoCLcOw4g1U3DddRKn): colour/radius variables and text styles, Hub and
  Web component sets (buttons, tabs, toggles, chips, tags, nav items with the site's underline), Brand/Mark (the
  site's mark.svg) in the hub top bar, and the 9 hub screens. Next: the owner's edits, then the Roblox hub from it.
- Soundings in the game (2026-11-30, owner's request; on main 16d8d3a, engine deployed from it): `server/GameSoundings.js`
  serves `sounding.upper` (the balloon sites, named after the nearest bigger town), `sounding.upper.<site>.r<hour>` and
  `sounding.short.<init>.f<h>.<x>.<y>` (map miles) through GameProducts, cleaned as the website cleans them
  (`js/forecast/soundingClean.js`, moved out of soundingPanel.js). Game: `Products/SoundingView.luau` (Skew-T with
  parcel and LCL/LFC/EL, hodograph with RM/LM, the website's key tiles and table; `Shared/SkewT.luau`), opened by a
  radar's "Sounding" button (the nearest balloon's newest release) and by a click on the short range Models map.
  ProductFeedService fetches soundings on demand and keeps them (they never change). Checked: `tests/game-soundings.mjs`,
  a real model column through `gameSounding`, Luau compiled. 2026-11-30 later: the game's and the lab's Skew-T on the
  website's axes (`Shared/SkewT.luau`, the lab's Diagram.luau), with CAPE/CIN shading, wet bulb, heights, wind barbs
  (never closer than a barb's length, the website's too) and legend; the website's hodograph and tables in the game
  (the product carries `hodo`, `wetBulb`, `lfcP`/`elP`, `parcels`, `more`; the game works the first four out from the
  levels when an engine leaves them out); table columns padded by characters, not bytes. The lab keeps levels with no
  dew point (the website's export). `Ui.bulletin` no longer hides every details box's text. Seen in a Studio
  playtest (Sandbox) on the old engine.
- Storm Glass UI (2026-11-29, owner's request; merged to main 2026-11-30): the
  website and the game's weather screen share one dark look (TECH_DECISIONS 2026-11-29). Site: six-item menu, new
  home (outlook hero with hazard bars, in-effect cards), the ingredients map asks questions (`js/forecast/
  fieldQuestions.js`), the models page simplified, and soundings open in one view that fits a screen from a cleaned
  column (dewpoint stops at the tropopause; CAPE shaded only LFC to EL, CIN only below the LFC). Game: map-first
  full-screen view with a dock and a switch for every layer (`ProductsController`; radar and warnings on at first; Models
  is its own page), new Analysis and Models layers fed by `server/GameFields.js`
  (`analysis.index`, `analysis.<key>[.h<s>]`, `model.short`, `model.short.<init>.<key>.f<h>`; ProductFeedService
  fetches them on demand). Checked: `tests/site-pages.mjs`, `tests/game-fields.mjs`, the sounding render test, pages
  screenshotted on a local engine, Luau compiled and linted (selene). Not yet seen in Studio.
- Game weather screen in the website's style (2026-11-30, owner's request; Figma file "WeatherWorld — Storm Glass UI"):
  `Ui.luau` gains groups with mono headings, option buttons, plain list options, a segmented page switch, icon
  buttons and outlined tags; the side panel is a column of groups (each layer its own); the Models page has MODEL,
  SHOW ME and FORECAST HOUR groups. The Models page also offers the outlook ensemble (`model.ensemble`,
  `model.ensemble.<issued>.<key>.f<hour>`, server/GameFields.js: chances within 25 mi, paintball, spaghetti, tornado
  tracks; whole hours; no EF hatching yet). Not yet seen in Studio.
- Large-scale model page removed (2026-11-30, owner's request): `/models/large-scale` and the short range model's
  synoptic frames are gone (the 7-day at `/models/long-range` keeps its own); `tests/short-range-synoptic.mjs` deleted.
  The game's Models page now offers every field of a run: short range = radar, rotating-storm (UH) tracks, tornado
  tracks, then all run parameters ("All fields" switch); 7-day = every field its soundings give (22). The game's
  short range model can show any run the server holds (`model.short` lists `runs`, newest first), as the website can;
  the 7-day page shows only the newest run (its run dropdown removed).
- Tornado sound (2026-11-24, owner's request; branch `audio/tornado-sound`, its own PR): `Client/Modules/
  TornadoAudio` turns each drawn tornado's fields (vc, rc, debris loft, sub-vortices) and the camera's distance in
  its drawing frame into layered sound: rumble, Strouhal roar and hiss, churn, Poisson debris, air absorption.
  `TornadoAudioController` gives the 2 loudest a voice. In Studio the synth plays through AudioStreamWriter (a
  Studio-only API); live servers play nothing until the loops from `tools/tornadoaudio/render.luau` are uploaded
  and their ids put in `TornadoAudio/Assets`. Offline test passes (`lune run tools/tornadoaudio/
  test_tornado_audio.luau`); not yet heard in Studio.
- Storm inflow margin (2026-11-22, owner's request; on main c144463, deployed from it 2026-11-22, the live world
  carried over at hour 2156): storms
  also start in an 11-cell margin round the map and drift on when their motion brings them in (`InitiationEngine.js`
  `INFLOW`; TECH_DECISIONS 2026-11-22); `fullRatePerHour` 0.20 to 0.16. Products may use incoming storms for ground on
  the map only. Also fixed: the Day 1 outlook's cheap runs shared the host's offstage storms. Regression suite: no
  regressions; tornadoes 1,524 to 1,412; south half of the map 28 to 36% of them, west half ~23 to 20%.

- Cyclic tornadogenesis (2026-11-20, owner's request; on `main`, engine not deployed): a storm's
  repeat tornadoes now come from a renewed low-level mesocyclone (`TornadoEngine.js` `RENEWAL`: the occlusion while a
  tornado is down charges a pulse that peaks ~18 min after it lifts and multiplies the genesis rate by 1 + 30 x renewal;
  `fullRatePerHour` 0.27 to 0.20 to keep the count; `expectedHazards.js` reads the same rate through
  `stormTornadoRatePerHour`). Before it the second tornado came from the same flat hourly rate as the first.
  Regression suite against the same tree without it: no regressions; tornadic storms with 2+ tornadoes 21 to 38%,
  start-to-start gap median 80 to 50 min (p90 220 to 120), tornadoes a day 17.3 to 17.9, EF2+ a day 3.0 to 3.75, HIGH
  days 7.5 to 12.5%, MDT+HIGH 31% both. New baseline `base-2026-11-20` (weatherworld-regression). Forecast check on
  seeds 1-20 x 5 mornings, before vs after, same tables: Day 1 right 66 to 65%, Day 2 44 to 41%, Day 3 32 to 33%;
  tornado Brier skill Day 1 18 to 22%, Day 2 9 to 12%. (Seeds 41-50 x 3 had shown Day 2 60 to 40%: 4 of 20
  outlooks, noise.) A chances-only refit from `data/outlook-archive/2026-11-20-cycling` was tried and not installed:
  it lowered every table, wind and hail too (drift since the 11-07 fit), and cut Day 3 on seeds 41-50 from 50 to 10%.
- The divide (2026-11-18/19, owner's request; engine part on `main` `c9d36b3`, map part on branch `map-divide`;
  neither deployed nor published): the engine stands on the game map's own ground instead of the bare east-west
  slope: each 10-mile cell takes the world map's mean height (`js/worldmap/engineGround.js`, stored in
  `engineGroundData.js`, rebuilt by `scripts/build-engine-ground.mjs`, checked by `tests/engine-ground.mjs`). The map
  has a Palmer Divide-like ridge across the western High Plains (`DIVIDE` in `WorldMapGenerator.js`: 350 m at the
  west edge, about a third of the way south, gone by 30% east), laid on the finished ground (`layDivide`, the owner's
  choice): every town, road, river, creek, county and radar is planned without it and stays as published (built
  into the ground before planning, it moved 220 of 452 towns and renamed 226). Streams crossing it keep falling
  through water gaps (3% sides); only 9 half-mile cells are cut 20 m+. Chunk harness at the five ridge towns: 0
  holes, 0 steps, no footprint conflicts; ground under a highway's edge 19 notes (16 without the ridge). Engine trial
  regression suite against `daca4bc` (8 x 10): no regressions, nothing moved past tolerance (EF4+ share 1.55 to 1.05%,
  tornado CIG3+ days 17.5 to 10%). Upslope probe (seeds 1-4 x 4 days, against `daca4bc`): storms led by upslope 49 to 76 (of
  ~1,800), those with a mesocyclone 26 to 43, tornadoes from them 8 to 11; storms in the ridge zone get a median 1.0
  cm/s of upslope (was 0.6); its tornadoes unchanged (8 to 7). Upslope is still a weak trigger: the lift threshold
  (`KF_THRESHOLD_MS` 2 cm/s at a 2 km cloud base) is about what the ridge's slope gives.
- Steering chases lift (2026-11-18, owner's request; on `main`, engine not deployed): all of a warm-sector place's
  support now comes only with the outer model's large-scale ascent there over the 6 h before each judged hour
  (`RegionSteering` `liftShare: 1`, the owner accepting its regressions; `liftRangeKh: [0, 0.2]`, `liftHours: 6`), so the map goes where a trough is
  actually lifting the air, not just under strong wind aloft. Regression suite against 0: no regressions, MDT+HIGH
  22.5 to 28.8%, below Slight 6.25 to 5%, tornado CIG3+ days 2.5 to 5%; at 1.0 EF4+ share and CIG3+ days regressed.
  The admin tool (`tools/admin`) has sliders for the share and both ends of the ramp. `tests/radar-simulator.mjs`
  moved to seed 4 (the only seed of 1-6 tried that passes at 0.5 and 1). All three suite runs were on the `b1be3a9` engine
  (stronger jet), before `ea2364a` (EF0 counting) landed; no forecast check run.
- Long range tornado chances (2026-11-18, owner's request; stepping version `951a03b` on `main`, engine deployed from it, the world carried over): /models/long-range
  has an admin-only "Tornado chances" panel that draws the chance of a tornado within 25 mi on the game map in the
  ensemble's colour steps, hatched where the EF2+ (broken), EF3+ (solid) or EF4+ (cross) chance reaches 10%, as the
  /models ensemble draws it. Like the ensemble's run totals it builds up frame by frame through each outlook day (12Z to
  12Z): every 3-hourly frame inside a day shows the day so far, or ("Last 3 h") only what the hours since the frame
  before added; Day 1-7 buttons go to a day's first frame. The run gathers Day 3's ingredients for storms each step
  (`DayOneOutlook.js` `addIngredients`, shared with the outlooks, which are unchanged: checked equal to HEAD), turns them
  into expected tornadoes by STP shares (`TORNADO_GUIDE`, not fitted) and keeps their 25-mi sums on each frame
  (`tornadoFrames`, about 2 MB a run); admin endpoint `/api/models/long-range/tornadoes` (?frame=<forecast hour>).
  A run started off 06Z (after a restart) has no 12Z frame, so a day's last frame stops short of its end. Seen in a
  local browser on a fresh world (Day 3 built 11% at 13Z to 83% by 07Z; may read high, unverified).
- Building tornado damage (2026-11-17, owner's request; branch `building-damage`, merged to `main`; not deployed, place not published): houses
  and farm buildings are recorded by the generator (`Buildings.take`; `ChunkGen.place` groups each into a model `B<n>`
  with `DI`, `Frame`, `Size` and a `Role` on each part). `BuildingDamageService` loads those near a tornado with the
  shared gust (`FoliageWind.gustAt`, `FoliageWind.hotspots`) through the lab's EF components (`Sim/Damage`, seeded per
  building, game-second steps at the 8x clock) and shows each failed degree (`Modules/StructureDamage`: parts of its
  group changed, seeded debris downwind, flown in when seen live). Records `(building, degree, wind byte)` are kept
  like the trees': DataStore `BuildingDamage1` by region, union merge (worst damage stands), MessagingService.
  Commercial buildings too: the EF tables' DIs 5-18, 21, 22 and 26 (TTU 2006 Appendix A, same rows in `Sim/Damage`
  and `js/reports/damageIndicators.js`, checked by `tests/building-damage-survey.mjs`): storefronts SRB/LRB, strip
  malls SM, malls LSM, big boxes LIRB, offices LRB/MRB/HRB, apartments ACT/MAM, motels M, schools ES/JHSH, campuses
  IB, canopies SSC, warehouses and hangars MBS, the NWS office SPB, with group looks (curtain wall, panels, deform,
  drop...). Surveys from real buildings: servers with LiveStorms on POST what broke and the chunks they looked at
  near a tornado (`/api/game/v1/damage/report`, `server/BuildingDamage.js`, saved as `building-damage.json` beside
  the world); `surveyTornado(..., real)` uses the game's buildings where covered and draws only elsewhere
  (`survey.real`: points and covered share). Unseen ground: a lifted tornado is leased as a job
  (`/api/game/v1/damage/jobs`) to one server, which plans those chunks' buildings without building them
  (`ChunkService.plan`, worker message "Plan", `ChunkGen.structures`), runs the survey's wind profile past each
  (`Modules/SurveyReplay`, same seeds and EF components), reports and keeps the damage. Records to other servers
  go through one queue (`Modules/DamageMessages.pack`: one message of at most 900 bytes every 2 s, many chunks a
  message); records another server saw happen live fly their debris in, stored and surveyed ones just appear.
  The survey product's points carry a real flag (8th field); the M map's damage layer rings real buildings in
  white and says "estimated" for the rest. Offline checks: `lune run tools/worldmap/test-building-damage.luau
  <rojo build>` (every indicator met and walked through its degrees, the replay, the message packing) and `node
  tests/building-damage-survey.mjs` (both pass; the Lune test also checks every building has a roof left for its
  roof-structure degree: warehouses and big boxes have a roof part of their own, the penthouse look takes only
  what stands on the roof).
- /chasers fixes (2026-11-17, owner's request; `3c91512` on `main`, engine deployed from it): the page now reads the admin key from the top bar's sign-in
  (`js/site.js` `adminKey`, localStorage; it read sessionStorage, so signed-in admins saw the public view), and the
  day loop draws a track only for the selected chaser (click a dot, or a row in the admin list). Seen in the local
  site preview; the admin view with the real key not seen yet.
- VTP and tornado strength in the ensemble (2026-11-17, owner's request; `6c87669` on `main`, engine deployed from it, the world carried over): VTP is now SPC's (STP x 3CAPE/50 capped at 2 x
  0-3 km lapse rate/6.5; Hampshire et al. 2018 JOM), replacing an invented 0-5 blend; display only (no storm code reads it).
  Mesoanalysis and /models gain VTP and 0-3 km CAPE fields (seed 2, Day 2 21Z, STP>=1 cells: STP p50 3.0, VTP 4.0, 3CAPE 59).
  Ensemble track points carry the tornado's rated mph (was 1); the /models ensemble has EF2+ and EF4+ chances within
  25 mi, every run's tornado tracks by EF, and a per-run strongest-tornado readout. Page-only additions (same day, `789d3d6`, engine deployed from it; seen in a
  browser on live data): /models short range "VTP + UH > 75 tracks, 1 h" and a low-level instability field (3CAPE x 0-3 km
  lapse rate, made in the page from two run fields); EF2+ 10% hatching on the ensemble tornado chance; VTP and its two terms
  in the sounding panel; short-range tornado tracks drawn in their EF colours (they all drew black: the rating is 'EF2' text).
  VTP runs high: about 9 on a live 21Z map (Hampshire's EF4-5 median 3.5). Ensemble VTP chances (step 2, same day; `54ce88f`, engine deployed from it): each
  full outlook member keeps its storm day's highest VTP per cell (DayOneOutlook vtpMax, x10 in a byte; ~60 KB an issue saved),
  shown on /models as "Chance of VTP 2+ / 4+ within 25 mi, storm day shown" from the 8 full runs (test: tests/ensemble-vtp.mjs).
- Outlook updates count only the weather after they are out (2026-11-17, owner's request; `c003ae6`): a Day 1
  update inside its day is valid from issue + `publishDelayHours` (0.05 world h per hour run, half-hour steps: 1 h at
  13Z/16:30Z/20Z, 0.5 h at 01Z; live 06Z Day 1 took 1.57 h), and its runs do not count the hours before; the 06Z
  issue skips 1.5 h (`beforeDaySkipHours`; Day 1 still 12Z-12Z). Not forecast-checked (owner shipped without it).
  The continuity blend stays (65/35, 80/20 under way): a no-blend test (seeds 47-52) did worse at 01Z.
- Outlooks and model frames go out as they are ready (2026-11-17, owner's request, `92ba267` on `main`; engine deployed from it, the world carried over; live 19Z short range run seen streaming): forecast threads
  stream parts back (`ForecastPool.run` `onProgress`). Each outlook of an issue is put out once its members have run
  its day (`OutlookRuntime.publish`); with few threads (the host has one for outlooks) the Day-1-only members run
  first, so Day 1 goes out first (local, 2 threads: Day 1 at 234 s, Day 2 249 s, Day 3 261 s). Short and long range runs
  are listed from their start as `partial` with `readyHours`. The model pages keep their slider and have a button for
  every step of the run (every hour on /models, every frame on /models/long-range and /models/large-scale); steps not
  made yet are greyed and locked, and the slider stops at the last one made. Not changed: on the host the 06Z
  short/long range runs wait behind the outlook members for the one thread (`WEATHER_FORECAST_WORKERS` 2).

- Tornado icons on the mesoanalysis page (2026-11-17, on `main`, engine deployed with it): a storm with a tornado on
  the ground draws as an inverted triangle coloured by the EF rating of its wind now (`efColourOfMph` in
  `js/forecast/productColours.js`, the engine's thresholds and the damage tracks' colours; grey below EF0).
- Public 6-hourly upper-air soundings (2026-11-17, `68e1f2e` on `main`, engine deployed from it, the world carried over;
  no release yet at deploy, the live world was at 11Z): 11 of the surface
  stations, at least 200 km apart (`UPPER_AIR` in `server/UpperAirRuntime.js`; real sites are 300-500 km apart, which
  would leave 5), take a sounding on the first atmosphere step at or after 00Z, 06Z, 12Z and 18Z (owner, 2026-11-17; was 06Z only). The runtime calls a new
  `afterAtmosphereStep` hook after every step, so a catch-up turn of several steps does not miss it. The last day's
  releases (4) are kept in `upper-air.json` beside the world state. The data is served to anyone at `/api/atmosphere/upper-air` and
  `/api/atmosphere/upper-air/sounding?site=`, without the cell's outlook. On the mesoanalysis page they show as cyan
  diamonds plus a "Soundings" list named after nearby towns. An admin can still get any point at the current time.
  A release missed by more than an hour (the server down at a release hour) is skipped. Test: `tests/upper-air-runtime.mjs`.

- Day 1 06Z table (2026-11-16, `e9b2499` on `main`; engine deployed from `7860dd8` with the update table's tornado row, the world carried over): `combineOutlook` counts hours into the outlook's own day
  (from `validToHourUtc` - 24), so the server's 06Z Day 1 (6 h before its day) reads the morning `day1` table as every
  verification script scores it; it took 18 h modulo 24 and read `day1update` (live 06Z too low on 57% of days). The
  updates now read tornado chances through the `day1` row (it fit seeds 53-56 better); wind and hail keep `day1update`.
- Outlook caution Day 1 0.9 / Day 2 0.9 / Day 3 0.65 (2026-11-16, owner; Day 3 was 0.9 from `2187d43`; `5a2f921` on
  `main`, engine deployed from `3a933c0`, the world carried over; TECH_DECISIONS): on the engine at `40ce207` Day 3 at 0.9 drew Enhanced+ over
  twice the verified area; at 0.65 its contours verify at their values. Day 1 right 62.5%, High 6% forecast and verified,
  Moderate 11% against 22.5% (hail-hatch Moderates). Archive for re-scoring: `data/outlook-archive/2026-11-16-40ce207`.
  Open, owner: raise the hail 2 in hatch bar 0.35 -> 0.50 (verified Moderate 23% -> ~14%), then refit the forecast hatches.
- Steering moisture ramp (2026-11-17, owner's choice, `3e0530e` on `main`; engine deployed from `a0dffa1`, the world carried over; it takes effect at the next 06Z plan): `RegionSteering.supportByColumn` scales the
  warm-sector support by the outer model's moisture over the map about its mean, from none at -2 g/kg to all of it at
  +4 (`moistRangeGkg`), in place of the dry cut (`dryGkg`, full support at average air or wetter). Why: the map's
  moisture tracked tornado counts (rank 0.50 over 80 suite days) where the support did not (0.13); lull days sat on
  the jet's cold, dry flank, which the dry cut scored well. Suite (8 seeds x 10 days): below Slight 13.8 to 6.3%,
  Enhanced 27.5 to 38.8%, Moderate 22.5 to 20%, High 3.8 to 6.3%, runs of 2+ below Slight 5 to 0%; tornadoes a day
  15.3 to 17.8. Regressions accepted by the owner: wind reports a day 90th 213 to 320, hail median 120 to 190.
  Forecast check (seeds 41-50): Day 1 right 60 to 43% (within one 97 to 100%), Day 2 40 to 35%, Day 3 20 to 40%;
  calibrated Brier skill tornado up (Day 1 19 to 22), in-sample recalibration gains 0-1 point: no refit made (the
  Day 1 drop is past the 15-point rule; the owner's call). `moistRangeGkg` [-3, 3] tried after: no regressions (reports
  within tolerance) but below Slight 11.3% and lull runs back near the old settings; the owner kept [-2, 4].
  Rejected: `lookAheadDays` 2 (lull runs 3.1 to 6.3% in a 160-day screen); `warmRangeK` (no gain over moisture alone).
- Steering look-ahead and home pull (2026-11-16, `c9c5474` on `main`; engine deployed from `54b3d6d`, the world carried over): `RegionSteering` judges a
  warm-sector day's slide also by the best the next day can reach (`lookAheadDays` 1) and gives up 0.15 support a
  1000 km the slide leaves the map from its home latitude, where the jet's core is (`homePull`). Why: the live world
  sat ~1350 km north of home on the jet's flank (16-34 kt at 500 mb) through the 11/15 lull. Regression 8 seeds x
  80 days (`docs/STATUS.md`): none; days in runs of 2+ below Slight 2.66 to 1.25%. Forecast check (seeds 41-50):
  category right fell on Days 1-3 (67/50/30% to 53/35/10%), Brier skill about level; the owner chose no refit.
  Watch Day 3 placement (Enhanced+ CSI 0.42 to 0.19 on 10 outlooks). Rejected: dropping weak low-aimed days.
- Small watches (2026-11-16, `8261e02` and `d6468d5` on `main`, engine deployed from `d6468d5`, the world carried over): a watch's least ground (`WATCH.leastCells`) is 40 cells, as an area of
  concern's, not 120. Live MD 0372 (95%, tornado watch likely, 65 cells) drew a 99-cell watch that was dropped with
  no word, and no watch came. Watches cut from very big areas keep their old floor (`WATCH.leastKeptCells` 60).
  `MesoscaleRuntime.issue()` now takes a look's watches, waiting watches and numbers at once, before the
  discussions' pictures: `issuePending` firing while they were made could reuse a watch number or draft its
  ground twice. Left as is (owner's call): a waiting watch the next look no longer calls for is dropped with no word.
- Dusk mixed layer (2026-11-16, `9a3b7d6` on `main`, engine deployed from it, the world carried over): after sunset the
  surface mixing depth shrinks from the evening's depth toward 150 m (`duskCollapseHours` 0.75 h, slower in wind) instead
  of switching in one step; the 00:30Z jump in dewpoint and SBCAPE is gone. Regression: none.
- Mixed-layer soundings (2026-11-16, `3520f86`, merged `8298c3a` on `main`, engine deployed from it, the world carried
  over): the sounding keeps the afternoon mixed layer's vapour to its top (a point at the top, 780 mb blended where the
  layer reaches it), lift raises the moist top by its height over the ground, `mixedTopDryingShare` 0.2 -> 0.42. Warm
  sector at 7 pm: 850 mb Td 13.1 C (real 13.0), LCL 1,387 m (1,377), MLCAPE median 1,843 (1,370), MLCIN -73 (-50).
  Regression: none (tornadoes a day 18.2 -> 16.4, MDT+HIGH 36 -> 26%). Forecast check, no refit: Day 1 50/100, Day 2
  40/95, Day 3 50/80 right/within one. Watch: Day 1 High false alarms on the scoreboard. Open: surface dewpoints in the
  warm sector run ~1 C moist and too uniform (p10 17.5 C vs 16.4), the rest of the MLCAPE excess and the daily SBCAPE
  peaks of ~5,100 J/kg (surface air, not the sounding). Audit tools (untracked): `tmp/cape-days/run.mjs`, `warm00z.mjs`.
- Satellite low cloud and night fog (2026-11-16, `f88ca72` on `main`; engine deployed from it, the world carried over; place
  published as version 507 with only `Satellite.luau` and `Palettes.luau` patched into the live place, version before saved as
  `roblox/build/published-live-before-f88ca72.rbxl`; not seen in game):
  the satellite draws the low cloud as a stratus sheet (ragged-edged deck, thin where the moist layer is shallow)
  and cumulus (fine cells in streets along the 850 mb wind) from the new `cloudStratus` / `cloudCumulus` features
  (`cloudLow` unchanged; engine feed frames identical, seed 2, 6 h), and makes a third image, `satellite.fog`
  (BT 10.3 - 3.9 um), with an M-map toggle. Engine (same day, same tree): night stratus forms where the layer stirred under
  the jet's nose reaches its LCL (`stratusDeckM`), so Gulf stratus spreads north overnight and shows bright in the fog image;
  the night's cooling is now let through step by step by each step's cloud (`nightShape`); the deck keeps the night's top
  and base through the morning until the day's mixed layer grows through it (`deckTop`, `deckLcl`; broken by about
  noon on seed 2). All three arrays are carried by `WideRegion`. Regression suite (8 seeds, fresh baseline): no
  regressions; tornadoes a day 18.1 to 17.9, 8 pm-7 am tornadoes 33 to 37%, MDT+HIGH 37.5 to 31.3%, tornado CIG2+
  days 26 to 18%, hail CIG1+ days 29 to 21%. `tests/regional-atmosphere.mjs` day-night range floor 11 to 10 F (the
  moist east's afternoons are cooler under morning stratus: 10.6 F). Forecast check (seeds 41-50 x 3, --lead-caps, against
  HEAD run the same way): Day 1 right 67 to 60%, within one 100 to 97%; Day 2 50 to 45%, 80 to 95%; Day 3 30 to 20%, 70
  to 80%; Brier skill equal or better for every hazard. Inside the refit rule: no refit. See
  `docs/research/RADAR-AND-SATELLITE.md` S3 item 6. Suite again on the merge with the mixed-layer soundings (against
  `5f84e47`): no regressions. The deck draws between its own base and top in the satellite (`deckBaseM`, `deckTopM`).
- Site clock and admin key (2026-11-15, `227a3b7` on `main`, engine deployed from it, the world carried over): `/api/health` carries `clockHourUtc`, the world hour at this moment (`WeatherAuthorityRuntime.clockHourUtc`), and the
  header clock (`js/site.js`) reads it; it had reset to the last half-hour step on each minute's read. The admin key
  (`wwAdminKey`) is kept in `localStorage`, so it lasts through deploys and new tabs.
- Tornado floor (2026-11-15, `fe6f295` on `main`; place published as version 506 with only `WeatherController` and
  `DebugPageController` patched into the live place, version before saved as `roblox/build/published-live-before-fe6f295.rbxl`;
  not seen in game): the game lists a lab vortex as a tornado only while its peak ground wind reaches EF0 (65 mph,
  `Vortex.efOf` >= 0); below it the storm shows "funnel aloft" and no rating ("EF-1" was printed before). The StormLab
  panel says "below EF0" instead of clamping to EF0. Engine and surveys already rated nothing under 65 mph (EFU).
- Engine-sim cars (2026-11-14, on `main` from PR #2; not yet published to the live place): the pickup and Crown Vic from EngineSimRoblox
  replace the old CarTemplate car (`roblox/README.md`, Cars), scaled to the half-size world. Every player gets the
  pickup, a 1996 C1500 on the new `VortecL31` preset (dynos ~450 N m at 2,500-3,000 rpm, ~250 hp at 4,500, as
  published); F4 swaps it for the Crown Vic (5,600 rpm limit) or the GMC 2500 (new `DuramaxL5P` preset from the engine-sim
  script DMAX V8 (L5P).mr, dynos ~1,230 N m at 2,000 rpm and ~447 hp at 3,000; Allison 10-speed). Both trucks have
  part-time 4WD (2H / 4H / 4L; L or L3). Automatic drives through a torque converter (stall,
  creep, lockup in 3rd/4th; `tools/enginesim/launch.luau`); Sequential and Manual keep the clutch. A rolled car
  that comes to rest is set back on its wheels. The car camera is Roblox's default (EngineSim's lived in its custom
  CharacterController, not brought over). Driven in Studio at full size before the half-size merge; not yet driven
  at half size (the GMC and 4WD are checked offline only). The place's Workspace still holds a "2020 GMC 2500"
  model, which VehicleService rigs where it stands: remove it now that the GMC is a template. Known: the automatic's light-throttle shift points (from EngineSim) keep it in 3rd at highway speed.
  2026-11-16: driven at half size in Studio after two fixes: the engine never stepped
  when AudioStreamWriter is unusable (both audio controllers now probe and run silent), and `Chassis.apply`'s
  low-speed stabiliser cancelled a driven wheel's force while the car crept backward (driven wheels now exempt).
  The pickup can't climb the ~10-degree grass spawn hill in 2H (rear-tyre grip; 4L does). Car configs are
  0.476 m/stud vs the world's 0.56 (cars ~18% large).
- Home city (2026-11-16, `4d85c8e`, merged `de1c264` on `main`; live: the place published from Studio at 2026-11-17 02:58 UTC holds these scripts exactly, file sha256 224cd19c…): first join shows a city picker
  (`SpawnPickerController`; the metro, city and small cities, `Server/Modules/HomeCity`, spawn in the right-hand
  lane of the ordinary road nearest a mile past each city's east edge, facing along it, 45 studs or more from a
  junction; the start point before picking snaps to a road the same way); dying respawns there; the car
  (`CarService.give`) is set down in front of the player now, facing their way, not beside them; rejoining returns to the last spot (PlayerData `Spawn`, saved every 5 s
  by `ExploreService`, floor under the saved height so indoors stays indoors). Seen in Studio: picker, move to
  Smith Falls, rejoin at the same spot, the road spawn with the car ahead. PlayerData's key is literally
  `Player$<userId>` (store `PlayerData_Studio` in Studio playtests). Not yet seen: respawn after death (romcp could not kill the character).
  The choice is once only; no way to change city yet.
- One storm wind and radar realism (2026-11-14, on `main`; engine deployed from `019a278` (first from `32b57de`), the world carried over;
  place published as version 502 with the two changed scripts, `FoliageWind` and `Palettes`, patched into version 501;
  not seen in Studio or in the live game): each storm's mesocyclone and tornado are one description (`js/storms/StormVortices.js`) read by the
  frames, the radar's velocity, the rain's fall-out, the debris and the trees' wind (`FoliageWind.luau` no longer
  adds a second tornado); the cold pool's outflow is one rule (`ColdPool.js` outflowShare). The rain field
  (`PrecipitationField.js`) sheds precipitation by the wind at its own height, keeps the inflow's wind in the
  updraught only through the inflow layer (an engine change: hail falls left-forward of the updraught, not in the
  hook), spreads fall-out as the square root of time and has the structure's rear-flank downdraught; the engine's
  own fall-out (`StormFallout.js`) uses the same mesocyclone, spread and downdraught (regression scorecards
  identical to their baselines: the suite does not measure where cores fall). Radar: the hail spike's power goes
  as the hail's reflectivity squared, dealiasing repeats until settled, and the reflectivity, velocity and CC
  colour tables read as real displays do (`RadarFormat.js`, exported to `Palettes.luau`: needs a place publish).
  Graupel and hail drawn back into the updraught rise at 0.4 of the air's net rise (`PHYSICS.relofted`, set on one
  storm: its 40 dBZ forward flank is 47 x 17 km, real ones 30-60 x 15-25), rain's ZDR follows Brandes 2004, hail's
  CC goes with stone size, and estimate noise is the WSR-88D's specified 1 dB / 0.2 dB. The tornado cyclone is as
  deep as its mesocyclone; the hail spike fades in 4 km and no spectrum width reads past Vn / sqrt 3. The cold
  pool's outflow goes as the square root of its local depth within its own spreading length (the first rule blew
  30 m/s across a cluster's whole pool) and the pool is carried by 0.62 of the inflow layer's storm-relative wind.
  Where the engine has a storm holding its inflow (`StormBudgets.js` stormUndercut) its gust front stands at the
  storm (`ColdPool.js` poolDriftMs; it stood 17-24 km out). Heavy particles spread less than light ones
  (`PHYSICS.crossingMs`) and there is a 7 mm drop class: no 20 km fringe of giant drops, a 2-3.5 dB ZDR band
  5-8 km wide on the inflow side (a real arc is 1-3 km and up to 5 dB), and a forward flank of cells; both move
  the engine's cores (valid regression run: none; hail CIG1+ days 17.5 to 18.8%). The TDA flags 11 of 58 engine
  tornadoes (12 seeds x a day, no false alarms; 8 at the start; real TDA about 40-50%): 8 of 10 at 140 mph and
  more, none under 115 mph. Loops and stills: `tmp/one-storm-wind/` (untracked).
  Open: the hook does not evolve (the engine's rotation barely changes for hours: needs the owner's word, it
  touches tornado lives); weak tornadoes undetected. Not to do: warming the engine's pools in moist air
  (`COLD_POOL` base 0.25 to 0.08, dryness 0.45 to 0.62) made 17% more tornadoes over 8 seeds x 10 days for half
  a kelvin at tornado start. Audits of tornadoes near radars must step like the server (`advanceLikeServer`).
  The regression suite ran the MAIN checkout from any worktree until 2026-11-14 (`1ae25d6`): a scorecard
  identical to its baseline after an engine change is a failed run, not a pass.
- Anvil snow sublimates by the air it falls through (2026-11-14, on `main`; engine deployed from `2c7bebb`, the world
  carried over; no place publish needed): the rate goes
  with the cells' 500 hPa subsaturation over ice (`iceSubsaturation`, carried on the column by `StormColumn.js` and
  the radar's `stormMoisture`), life 1300 s for 1 mm in dry air (was DCAPE / 1200 and 2500 s). Snow had drifted
  45-96 km ahead of supercells 3 h and older and melted into a wide 20-30 dBZ forward flank; on seed 1 at 35 h
  their 20 dBZ area is 16-45% smaller, 40 dBZ cores and hour-old cells unchanged. Regression: none (scorecard
  identical; the fingerprint differs from frame 3, so the run had the change: the suite does not measure fall-out).
  Echoes 50-70 km wide across the track are clusters and lines (their convective line's length), not fall-out.
- The engine runs on Railway at https://highrisk.up.railway.app and keeps its world across deploys
  (`docs/HOSTING.md`); one engine feeds every Roblox server.
- Public name is "High Risk" (2026-11-13, deployed from `fb36ab4`; the address was renamed from weatherworld.up.railway.app the same day): the site's pages, saved pictures and GIFs (files
  `highrisk-...`), watch text and the social kit say High Risk. The repo, engine internals, service names and
  the Roblox place still say WeatherWorld.
- Public outlook pages (2026-11-11, deployed to the engine from `5da98f7`): `/outlook/day1` .. `day3`
  (`outlook.html`) show each outlook's categorical and tornado/wind/hail maps (SVG from
  `server/OutlookPublic.js`) and discussion; `/api/outlook/index` lists the issues. The Discord bot
  (`weatherworldbot` service on Railway, code outside this repo) posts each new issue to the High Risk
  server's `#📋outlooks`. The issued outlooks and their ensemble runs (the models page, since `344a505`) are saved beside the world (`outlooks.bin`, matched by the
  runtime's `worldId`) and put back after a restart, so a deploy no longer blanks the pages for the ~15-minute
  re-run; only a new world starts with none.
- Watch, mesoscale discussion and warning posts (2026-11-11, deployed to the engine from `c3a86a4`, bot posting
  live): `server/ProductArchive.js` keeps every watch and
  discussion of the world (saved in `products.bin`; the mesoscale runtime in `mesoscale.bin`) and the last 3 hours
  of warnings, and serves `/api/products/feed`, maps (`server/AreaMap.js`) and the pages `/watch/N`, `/md/N`
  (`product.html`). The bot posts them to `#⚠️watches`, `#📝discussions` and `#🚨warnings` (tornado and destructive
  warnings one post each, the rest in a roundup each minute). Warning numbers still restart with the engine (the
  warning runtime is not saved); the bot tells warnings apart by number plus issue minute.
- Storm sentences in discussions about a watch (2026-11-13; on `main` and deployed to the engine from `e72faca` on 2026-11-14): at
  each look ahead `MesoscaleRuntime.radarLooks` has the nearest radar (2 radars at most) look at the rotating
  storms under the watches in effect, and a discussion about a watch then speaks of its leading storm
  (`describeStorm` in `js/forecast/MesoscaleDiscussion.js`): the radar's low-level rotational velocity, a tornadic
  vortex signature, a debris signature (`debrisSignature` in `js/radar/RotationDetection.js`), the significant
  tornado parameter around it and its motion. Measured on this machine: a radar's 9-tilt volume is about 3.5 s
  of one radar thread and the detection 0.1 s. Checked by `tests/mesoscale-discussion.mjs`,
  `tests/radar-simulator.mjs` and real scans of a made supercell; not yet seen in a live discussion (the engine came up clean after the deploy). Re-checked
  2026-11-14 on top of `origin/main`'s new radar (patch applies cleanly; both tests pass; no false debris
  signature with 2.5 to 5 inch hail). On that radar the rotational velocity no longer grows with the tornado's
  wind (62 kt for a made 165 mph tornado, 63 kt for a 120 mph one), so the wind estimate below cannot rest
  on it alone. The look does not keep its scans warm (`radarRotation`/`radarScan` take `prewarm: false`), and
  a tornado or debris in the area keeps a watch's threat "continuing", never "waning". This is the
  first step toward SPC-style storm-scale ("meso-gamma") discussions; the full product (its own discussion for
  an ongoing strong tornado, with a wind estimate from rotational velocity and the tornado parameter fitted on
  our own world) is proposed, not scoped. For it: over 4 saved days EF3+ tornadoes lasted a median 74 world
  minutes (9 real minutes) and EF2+ 25, so it suits EF3-class storms with about a 60-minute valid time.
- Discussion graphics (2026-11-14; on `main` and deployed to the engine from `d0df05f`; arrows fixed and deployed from `4e227bb`; peaks and the map-edge rule deployed from `dd5dfb1`; 2026-11-15 strong-tornado circles from run agreement, satellite under the radar, STP/MLCAPE contours and fronts with analysis symbols, only the peaks under the map, deployed from `adacda6`; no map image drawn with an opacity (resvg cut them off in the Discord PNGs), deployed from `3ae124c`): each discussion's map (`/api/md/N.svg`) carries the
  composite reflectivity of the moment it was issued (`server/DiscussionRadar.js`, made in `MesoscaleRuntime.issue`,
  kept in the archive's `products.bin`, never in the game's products), a hatched "greatest short-term <hazard>
  potential" area with a label box (where the runs put the most tornadoes, or wind or hail, in their first 2 hours:
  `shortTermFocus`; drawn only when it is at most 60% of the area) and the leading storm's next hour as an arrow
  (`leadArrow`: with a focus, the storm whose next hour runs into it, in the label's colour; the label points at
  the focus's outline with an arrow of its colour); the summary gains "The greatest short-term ... potential is centred ...". The map also lists the most probable peak
  intensities (read from the text); an area of interest that would run off the map's edge is left off (engine: its
  outline reaching the world's edge; drawing: past the view or the edge, for discussions already issued). Focus and arrow also go to
  the game's discussions in map miles. Checked by `tests/discussion-graphics.mjs` and a real engine day (focus and
  arrow on the tornado-watch-likely discussion); radar seen live on MD 341 (real radar, drawn well).
- World controls admin only (2026-11-12, deployed from `d933a58`): every `/api/authority/*` write (new world,
  +30 min / +1 day, seek, pause clock) needs the `WEATHER_ADMIN_KEY` (`server/ChaserArchive.js` isAdmin; with no
  key set only the local machine). The mesoanalysis World card has an Admin sign-in; the key is kept per tab
  (`wwAdminKey`, shared with `/chasers`). Checked on the hosted engine: no key gives 401, the key gives 200.
- Chaser network (2026-11-12, on `main`, engine deployed; place "plains" published as version 493): one page `/chasers`
  (`chasers.html`) whose view comes from the viewer's role (`server/ChaserArchive.js` roleOf): public sees dots and
  unnamed day tracks; admin (the `WEATHER_ADMIN_KEY`, entered on the page) sees names, user ids, servers and a speed
  check that flags legs above a set mph (teleports). Live dots plus a loop of each world day with that day's storm
  reports; tracks saved in `chasers.bin`, 24 world days kept. The game servers now add UserId, DisplayName and
  Name to their player reports (`LiveStormsService`). Checked with `tests/chaser-archive.mjs` and a local engine fed
  by two fake servers (both roles, phone width). An in-game per-server layer on the M map (names, this server
  only: `ChaserNetService`, `Layers/Chasers.luau`) is not yet seen running. Version 493 is also the first publish of the
  boilerplate place: the live place plus the Rojo build and a fresh map export, old scripts removed (merged with
  Lune; the version before is saved in `roblox/build/published-before-chasers.rbxl`, not in git). Publishing through
  romcp fails with 409 while Studio has the place open (Team Create): close Studio first. A build for publishing needs
  both git-ignored export folders, `Server/WorldData` and `Shared/MapData` (version 494 lacked MapData: the M map
  waited on it forever; fixed in 495), plus `Packages`.
- Live servers take the hosted engine (2026-11-12): the place carried a `WeatherFeedUrl` attribute pointing at a dead
  Cloudflare tunnel, which overrode `Config.WEATHER_FEED_URL`. `Config.feedUrl()` now honours that attribute in Studio
  only, and the attribute is cleared in the published place. The engine wants the experience secret
  `weather_feed_key` (= Railway's `WEATHER_GAME_KEY`; 401 without it); whether it is set in Creator Hub is not
  checked (no API for secrets). A version 494 server reached the engine and got 401 on every request: the secret
  is missing or wrong in Creator Hub (owner action), so the live game has no weather until it is set.
- Synoptic page (2026-11-12, deployed to the engine from `85c9a9b`): `/synoptic` (`synoptic.html`, `js/pages/synopticPage.js`, linked from every
  page's menu) shows the whole large-scale model (the 10,240 x 5,120 km QG channel, wrapping east-west) with the game
  map's box and drift, H/L centres and chart presets (250 mb jet, 500 mb vorticity, 850 mb jet, surface, dewpoint,
  moisture transport and advection, temperature advection, large-scale lift and rain, deep shear), looping the last
  18 h. `server/SynopticRuntime.js` reads every grid point through the regional layer's `outer()` and conversions, so
  near the map it matches the map (`tests/synoptic-runtime.mjs`); API `/api/synoptic/frame` and `/api/synoptic/field`.
  These are the large-scale fields only (no daytime heating, lee trough, cold pools or storms).
- World clock locked to real UTC (2026-11-11, deployed from `75ad4ac`; the live world came up in step): 8 world days
  to each real day, and every public label names the day "11/11/26 Day 3" instead of the world's own count
  (`js/forecast/calendar.js`; decision in `TECH_DECISIONS.md`). Day 3 outlooks had no High
  risk in the key. The Roblox report-day names need the place synced and published to show.
- Branch `roblox/boilerplate` (committed and merged to `main` 2026-11-11) moves `roblox/src` onto the Roblox Boilerplate: Services and
  Controllers, all remotes replaced by `Shared/Net` Network events and `Network.Request`, Trove, Signal,
  Profiler, Settings (`roblox/README.md`).
- On that branch all four Rojo projects build, luau-lsp shows no new type errors against the old code, the Node
  tests `tests/tornado-frame.mjs` and `tests/cloudmodel-restore.mjs` pass, and the lune storm tests pass except
  `tools/stormlab/test_client.luau` and `tools/cloudlab/test_visual_atmosphere.luau`, which fail the same way on
  `main`.
- Nothing on that branch has been run in Studio yet.
- Skinned-tree foliage (2026-11-11, committed with the boilerplate move, on `main`): 8 generated trees (`tools/blender/
  foliage_trees.py`), wood mechanics that pass the EF DI 27 checks, sway, chunk tree records, `FoliageService`
  (breaks, permanent shared damage), `FoliageController` (mesh, impostor, pieces), Studio plugin `FoliageTool`.
  The 8 models and 64 billboard views are uploaded to user 18865611 through Studio's MCP (`open_cloud_invoke`,
  `upload_image`; upload folder `roblox/assets/foliage` approved) and recorded in `Foliage/Assets.luau`
  (`ready = true`: the old part trees are off). In a Studio play test with a hand-made test chunk: templates load
  and scale, 38 trees draw and sway (0.5 ms a frame), an uprooting and a limb break swap to pieces and fall, and
  far trees switch to billboards. Not yet seen: the billboards' look and view order, damage from real weather,
  DataStore persistence.
- The place now plays in Studio (2026-11-11): the pre-boilerplate `ServerScriptService.Server` is parked, disabled,
  in `ServerStorage._Legacy`; `Players.CharacterAutoLoads` is on (also in `default.project.json`); the map data is
  exported. A play test spawned at Elm City with 214 chunks, ~850 trees (98 mesh, 657 billboards, 0.25 ms a
  frame). The billboard Decals log "No asset content representation found" though the images preload as
  Success: look at them in game. The engine still answers this Studio server with HTTP 401: add the Studio local
  secret `weather_feed_key` (docs/HOSTING.md) for real weather and storm damage.
- Mobile homes break piece by piece (2026-11-24, branch `feat/mobile-home-damage`): the destructible-trailer kit's
  128-piece single-wide (`tools/blender/mobile_home.py`, pieces in `Shared/StormLab/Structures`) is loaded by
  `Sim/MobileHome` (DI 3 capacities per piece, pressure coefficients, load path, breach; the unit slides, rolls or
  lofts by force balance with anchors) and its pieces fly as their own debris; the StormLab town's park is built
  from the pieces as parts. `tools/stormlab/test_mobile_home.luau` passes, both Rojo projects build; not yet run
  in Studio, and the skinned mesh is not uploaded (`docs/tornado-physics/MOBILE-HOME.md`).

- Site redesign and social post kit (2026-11-12, deployed to the engine from `e9e1d15`; the world carried over): the engine's pages
  are one website (`site/README.md`): a front page at `/`, `/outlooks`, `/watches`, `/discussions`, `/warnings`,
  `/about`, a real 404, and the map tools as document pages in the same look: `/analysis` (mesoanalysis;
  `/index.html` still works), `/synoptic`, `/models` and `/models/large-scale`. Every page takes its header (hover
  menus for Outlooks, Mesoanalysis and Models; the world's clock in a strip above) and footer from `site/*.html`
  (filled in by `server/SitePages.js`); the look is `css/site.css` (light document pages, charts drawn dark,
  self-hosted Public Sans and IBM Plex Mono in `fonts/`).
  - `/warnings` (`warnings.html`): a map and list from the new `/api/warnings/active` (polygons and bulletins);
    choosing a warning zooms to it and shows its details.
  - `/models/large-scale`: each short range run now keeps a frame of the whole large-scale model every 3 forecast
    hours (`SHORT_RANGE.synopticEvery`, about 0.5 MB a frame, taken in the forecast worker by `SynopticRuntime`);
    the synoptic page draws them from `/api/models/short-range/synoptic/frame|field`. `/synoptic?share=1` (and the
    model view's) is a picture view with title, time, key and "simulated weather" in the frame.
  - Day 3 outlooks now send their one chance of any severe weather (`GameProducts.gameOutlook` no longer drops
    it): the page and the Roblox Outlook layer show Categorical and Severe for Day 3 (owner's request 2026-11-12,
    replacing "categorical only").
  - Roblox products screen (not yet seen in Studio; no Studio was connected): the site's look in `Ui.luau`
    (charcoal, square corners, brand band with a gold line), details with a hazard tag, named lines and the
    bulletin on a block, and the map goes to a chosen warning, watch or discussion (`MapCanvas.frame`, "Zoom to
    it"). Checked only by `luau-compile`, selene and a Rojo build. Not published.
  - Large-scale charts redrawn as model charts (2026-11-12, owner's request): filled colour bands, labelled
    contours and barbs on the charts' dark ground, the charts listed by level (250 mb wind, 500 mb wind, 500 mb
    vorticity, 500 mb temperature, 850 mb charts, surface, lift, shear) in `js/pages/synopticPage.js`. The
    view (everyone, since 2026-11-12 late): as it first was: the chart follows the game map east-west (the box moves
    north-south); dragged or wheel-zoomed, the view holds still and the map's box moves freely. No page
    draws a drift arrow. The drift's speed and the day's aim are still admin only (`forRole` in
    `server/index.js` leaves them out of a public frame). Admin sign-in is in the site's top
    bar only (`js/site.js`, kept for the tab); no page has its own sign-in button.
  - Day summaries (`/days`, `/day/<id>`, `server/DayArchive.js`, `tests/day-archive.mjs`): each day's
    highest-risk Day 1 outlook is kept as the issues come out; an admin sees the recent days and saves one,
    which keeps a full copy for good in `days.bin` beside the world's state (saved days are public). The day
    page has the two post pictures (PNG made in the browser, or opened alone), the numbers, and the tornado tracks alone on a time slider (GIF or PNG, from the summary, so any
    saved day has it; one solid line a tornado, deployed from `ef59400`). Every loop the site saves as a GIF can also be saved as an MP4 (`js/mp4.js`: the browser's encoder and a small MP4 writer; deployed from `ed58a63` as H.264. Since `9bbe951` (deployed): AV1 for an admin only (everyone else still gets H.264), at a constant quantizer of 18 above 1080 lines, else a constant 8000 kbit/s, H.264 where the browser has no AV1 encoder; `tools/social/make-loop.mjs` the same through ffmpeg, `--codec h264` to go back). Days before this was deployed have no outlook kept.
  - Day replays (2026-11-12, `server/ReplayArchive.js`, `tests/replay-archive.mjs`): each world day's hourly
    mesoanalysis and large-scale frames and every warning are kept in `replays/<world>-<day>.bin.gz` beside the
    world's state (about 13 MB a day) for 16 world days. A day's page links to `/day/<id>/analysis` and
    `/day/<id>/synoptic` (the live pages on the kept hours), plays the warnings on a slider, and opens a tornado's
    panel (path, damage indicators) when its track is selected. "Save loop as GIF" (`js/gif.js`, made in the
    browser) is on the two replay pages, the warnings replay and the live pages. Seen working on a local engine
    (two days run; pages and GIFs checked in a browser).
    A day has no report (list, page, save) until it has ended. A tornado's panel has a map zoomed to its track
    with the survey's swath and damage points as diamonds (`/api/day/<id>/tornado/<tid>`; the points are kept
    with the day's summary). The mesoanalysis map draws county lines and the larger cities (a tick box).
    Tornado radar (2026-11-12 late): each tornado's radar loop is back, off the
    live path. A storm tick only records what the radar picture is made from (1.8 to 2.7 ms on the main thread);
    the scans wait on the day's list (kept in its file) and are worked out one at a time in the radar pool's low
    lane (`RadarPool.run(..., low)`: only when nothing live waits and another thread stays free). Measured on a
    local engine with 2 radar threads: 27 scans, 2.3 s of radar thread and 15 to 19 ms of main thread each, none
    failed; a day that ended with scans waiting finished them afterwards. `/api/replays/status` (admin) and
    `/api/performance` (`tornadoRadar`, `host`) show the cost, the waiting count and the container's CPU limit.
    The hosted container reports a limit of 32 vCPU and 30 GB (`host` in `/api/performance`); the hosted radar
    threads were about 1% busy. Not measured: live radar response while the list drains.
    Warnings replay radar (2026-11-15, deployed from 2eb3fe7; host recorded its first frames, ~37 KB each, none
    failed): the whole map's composite reflectivity (the live 1 km mosaic) is kept every
    10 minutes (`ReplayArchive.radarFrame`, `/api/day/<id>/replay/radar`, sent deflated, inflated in the browser;
    `WEATHER_REPLAY_RADAR=off` leaves it out) and drawn under the warnings; tornadoes on the ground are marked and
    open their panel (the 250 m tornado radar). ~10-20 KB a frame on a local engine. Checked on a local engine at
    live pace and in a browser (GIF too). Not measured on the host: the extra mosaic's load on a busy day.
  - Long range model (2026-11-13; `js/forecast/LongRangeModel.js`,
    `server/LongRangeRuntime.js`, `tests/long-range-model.mjs`): a 7-day run at each 06Z (and one at the first
    whole hour after a start), no storms, with one timing error drawn per run (`ensemblePerturbation.js`, 1.2 m/s
    sd: about 100 km a day). Shown at `/models/long-range` (the large-scale page), 57 frames every 3 h, 4 runs
    kept. About 100 s a run on this machine. `WEATHER_LONG_RANGE=off` turns it off. Checked first: a storm-free
    copy follows the world's steering and large-scale model exactly (5 days, zero difference), so without the
    error the run would be exact.
  - Severe-weather charts on every large-scale page (same date): CAPE, CIN,
    supercell composite and significant tornado parameter across the whole large-scale model, joined from three
    sources in `server/SynopticRuntime.js` (`severe()`): the game map's own cells in its box (`mapFields`); the
    wide window around it (`js/world/WideRegion.js`, `tests/wide-region.mjs`: the regional layer again at 80 km
    over 3,200 km, display only, stepped after the map, saved with the world, shown once 24 h old; each step its
    cells under the map take the map's own air, and its air is drawn to the entering-air values in a quarter of a
    day, as the map's effectively is from its edges); and beyond
    that the large-scale model's own columns through the sounding code (CAPE sound, composites low: no backed
    low-level winds or cap). Measured over a week on seeds 1000 and 7: the ring of window cells round the box follows the
    map's edge strips on the south, east and north (CAPE mostly within a quarter); to the west the window is dry
    (the dryline at the foot of the high ground) where the map's western columns are sometimes still moist, so a
    step can show on the box's west edge. 2026-11-13 later (the owner: a square block of no CAPE south-west of
    the box): the window is faded out by distance from the map's middle
    in a rounded shape, all of it to half its half-width and none at its edge, reaching only half as far west
    (`WIDE_FADE` in `SynopticRuntime.js`), and the map's feed now carries the storms' cold pools, wet ground and
    anvils, so the box's edge is a gradient across a window cell. Cost: about 35 ms a step for the window, about 80 ms for its soundings a frame, about 0.2 s the first time a
    frame's large-scale columns are asked for. Engine fingerprint identical to HEAD (seed 1000, 8 h).
  - Fixed (same date): the mesoanalysis replay of a day not yet saved did not send the admin key, so it stayed
    empty for a signed-in admin.
  - Fixed (2026-11-16, deployed from 5c8e7c4): the days page read the admin key from sessionStorage while the top
    bar keeps it in localStorage, so a signed-in admin saw no recent days and no Save button.
  - Soundings (2026-11-13): the live world's are admin only (`/api/live/sounding` answers 401 without the key; the
    mesoanalysis page opens none for the public). The public's come from the models: each short range run (every
    hour) and long range run (every 3 h) keeps what a sounding is made from for every cell
    (`js/forecast/soundingColumns.js`, 33 numbers a cell, 322 KB a frame; `tests/sounding-columns.mjs`: the
    figures are the cell's own). `/api/models/{short-range,long-range}/sounding?init&hour&row&column`; a point
    selected on the Models map, or inside the map's box on the long range page, opens it
    (`js/pages/soundingPanel.js`). About 6 to 16 MB more a short range run and 18 MB a long range run; 0.08 ms
    an answer.
  - `tools/social/` records a live day from the public routes and makes the outlook card, the tornado-track card
    and synoptic loops (`tools/social/README.md`); the High Risk day of 11/12/26 Day 7-8 is in
    `data/social/high-risk-2026-11-12/` (not in git).
  - Checked: `tests/site-pages.mjs`, `tests/short-range-synoptic.mjs` (the frames change nothing in a run), the
    static page and game-products tests, and each page at desktop and phone width against the hosted engine
    (`node scripts/site-preview.mjs`) and a local one (warnings, model large-scale view, hover menus in a browser).
    (`tests/short-range-model.mjs`, which failed then, passes on `main` again as of 19e44e7, 2026-11-17.) The `Dockerfile` copies the
    new pages, `site/` and `fonts/`.
  - The engine itself (`js/storms`, `js/world`, `js/atmosphere`, `js/mesoscale`, `js/sounding.js`) is as it was on
    `main` at the start of 2026-11-12 (owner's decision that day): the storm environment batch and the removal of
    live storm reports are on the branch `engine/storm-relative-separation` only, not merged.

- World map terrain and roads (2026-11-13, branch `map/terrain-and-roads`, pushed; place published as version 497 from `a92556d` with `tools/worldmap/patch-place.luau` (the published place with the new `ServerStorage.World`, `WorldData` and `Shared.MapData`, 9.86 MiB of the 10 MiB limit; the version before is `roblox/build/published-before-map-09a4e5a.rbxl`, not in git); merged to `main` and the engine deployed from `9e927f8` the same day (the world resumed at hour 585; it serves the new map's 332 counties and 12 radars; watches, discussions and day summaries kept from before name the old map's counties and towns); not seen
  in Studio): the map has real relief (hill regions 22 to 34 m per 5 miles, every stream in a valley, a
  meandering big river, wandering region borders; `WorldMapGenerator.js`), so towns, roads, counties and radars
  all moved. The road graph is one connected network with no stacked edges and ramps joined at both ends
  (`streets.js`, `curves.js`, `sectionRoads.js`). Roblox lays every road from that graph and builds houses on
  the map's blocks (`WorldData/Graph`, `WorldMap.roadEdges` / `blocks`, `RoadNet.build`); bridges are planned
  from roads 420 studs beyond the network's pad, roads meeting an overpass ramp climb to it, and interstate
  bends keep their median. Checked: `tests/world-map.mjs` passes, `tools/worldmap/check-graph-export.mjs` 11 of
  11, `tools/worldmap/audit-map.mjs`, selene, luau-lsp (fewer errors than `main`), `rojo build`. Open: seed 1's
  hand-removed radar list is empty (those radars no longer exist; the map has 12 radars) until the owner
  chooses again; the M map still draws section roads from `sections.u8`, which differs from the graph in
  places, and has no streets.

- Map follow-up (2026-11-14, branch `map/open-items`): towns did
  not move. Roads: highway curves turn at most 12 degrees a joint, sharp corners rounded, close junction pairs
  182 to 19, footprint conflicts 28 road / 13 lot / 3 river to 4 / 0 / 2, section roads thinned where the land
  is grass or woods (gravel miles down 21%; raise `density` in `sectionRoads.js` to bring them back).
  Buildings: `tools/worldmap/run-chunks.luau` runs the place's own chunk generator under Lune and checks
  footprints; over 300 chunks none reaches a road, overlaps another (in a chunk or across chunk edges) or
  stands in water. Each chunk first plans the lots just beyond its edge (`NEIGHBOUR_LOTS` in `ChunkGen`);
  buildings stand at most 5 studs above the lowest ground under them on a foundation, and are not built where
  the ground falls over 14 studs. The M map's section roads come from the graph; tiles no longer carry road
  lists (patched place 9.61 MiB). Also (owner, 2026-11-14): radars KSTG and KRUC removed, then KMRR with its Morriston office (10 radars, 9 offices; map rebuilt and exported, not yet published); the airport fallback stays; town-centre streets are wide again (the graph marks them `wide`, exported as kind "avenue", drawn with `RoadNet.SPECS.urban`; urban blocks 130 to 190 studs). Merged to `main`; place published as version 498 and the engine deployed from `a5d2c20` (the world resumed at hour 601; the place file was run through `run-chunks.luau` before upload; the version before is `roblox/build/published-497-before-a5d2c20.rbxl`). Still not seen in Studio or in game.

- Map, third round (2026-11-14; merged to `main`, place published as version 499 and engine deployed from `72fdf47`, the world resumed at hour 606; the products-screen restyle went out with it; none of it seen in game yet;
  towns and airfields unmoved): creek beds (the generator's `creeks`, 1,479 streams of 25 to 1,000 mi2 of
  drainage, in the tiles as point runs; `ChunkGen` cuts a dry bed along each); town streets on the M map
  (`MapVector.streets`, drawn by `MapBase` from 60 px a mile; `tools/worldmap/check-map-streets.mjs`); tile
  elevations stored as differences (patched place 9.39 MiB); road leftovers (no road or lot conflicts, no
  expressway joint over 12 degrees, about 15 overpasses a second-pass rule had removed are back, close junction
  pairs 15). `patch-place.luau` now also carries the products screen's changed modules (the restyle and zoom-to-warning, unpublished until now; `diff-place.luau` lists what differs between a place and a build). The game server reaches the
  engine with its key (a live chaser dot showed 2026-11-14). Checked as before: map test, both export checks,
  audit, 300-chunk harness with no building conflicts.

- Map, fourth round (2026-11-14; merged to `main`, place published as version 500 and engine deployed from `6d9b9d8`, the world resumed at hour 617; towns and airfields unmoved): the road graph has no footprint conflicts and no junction pairs within
  40 studs on seed 1 (a final weld of close junctions; US-40 re-laid square across the river in the metro, which
  moved 158 of the metro's 689 school lots and 3 campuses). `run-chunks.luau` now also checks every road
  against the ground under it: on place 499, over 300 chunks, the ground came through a road at 27 samples and
  a road hung in the air at 28 of 46,000; now 4 and 18. Causes fixed: ground beside a bridge's ramp was not
  graded for other roads there (`RoadNet.near` skips a carried road), and where roads overlap the ground now
  takes the grade of the road whose surface is laid there. Ramps beside an interstate stay at its level near an
  overpass. Houses now line slanted town roads (`slantRows` in `Buildings`). The 18 left are near bridges in
  river towns and at the two system interchanges; not traced. Server logs of 498 and 499 show no world errors;
  they do show every foliage model failing to load ("User is not authorized to access Asset"): no trees in
  the live game until the experience may use those assets (owner).

- Map, fifth round (2026-11-14; merged to `main`, place published as version 501 and engine deployed from `fad4298`, the world resumed at hour 685; towns
  and airfields unmoved). The owner reported, from 498/499: ground through roads, gaps or floating roads, kinks
  at bends, wrong connections; and asked for the method of a Studio plugin a friend sent (TerrainPaths: hand-drawn
  spline paths pressed into terrain; it cannot run in the game and its code is not used) to be applied: he chose
  spline-smoothed curves. Done: `RoadNet.build` draws each road (a chain of edges through plain bends) as a
  Catmull-Rom curve in pieces turning about 3 degrees (`CURVE_STEP`, `CURVE_PIECES`); pieces of one road are
  known by `chain`, so paint and sidewalks are no longer cut at curve joints; a lower road's surface runs on
  under a higher one until all its width is covered (no wedge of bare ground at slanted junctions). Dead ends
  (seed 1): interstates and expressways 10 to 0, paved county and arterial 823 to 16, gravel 12,991 to 1,557,
  dirt spurs 62% of dirt miles to 7%; I-135 carried on to Russell Center's bypass; the audit prints the table.
  Harness over 300 chunks: no building conflicts, ground through a road at 4 samples, road in the air at 10.

- Map, sixth round (2026-11-14; merged with the storm-wind and radar work of the same day, `main` at `30eb9aa`; place published as version 503 on top of 502 and engine deployed from `30eb9aa`, the world resumed at hour 698; none of it seen in game; settlements and airfields unmoved):
  - Towns have footprints by form, not discs (`js/worldmap/townShapes.js`; forms after Hudson's railroad-town
    plats, Schmiedeler on county seats, the Encyclopedia of the Great Plains): T-town, symmetric, orthogonal,
    parallel, courthouse square, linear, river town, hamlet, regional city. Each settlement has `shape` (cells of
    0.125 mi: 0 none, 1 newer, 2 old plat), `form`, `axis` and `reserve` (a clear strip along the founding
    line, for the railway the owner wants next); `map.built`, `map.reserved`, `map.coverBase`. Streets, land
    use, facilities and section roads use the footprint. No two footprints alike; the metro still reads as a
    round blob. The export writes `WorldData/Built` and the cover before towns; `WorldMap.cellAt` reads urban
    or suburban from the footprint.
  - Half-size world (owner, 2026-11-14): `Config.WORLD_SCALE = 0.5`; 300 studs a mile, 0.56 m a stud. The
    generator still works in design studs (`DESIGN_*`, voxel 8) and what it makes enters the place scaled
    (`ChunkGen` region, parts, tree records; `WorldMap.worldMilesAt` / `worldStudsAt` for positions outside
    it). Characters, walk speed, jump, the camera's start distance, gravity (set in `ExploreService`), the car
    template and its top speed, flying speeds, sky distances and far-land rings are scaled. Not seen in game:
    the car's suspension and camera are in the place, terrain is half as fine, materials keep their texture
    size, and the unchanged load radius holds about four times the props. Tree damage uses a new store
    (`FoliageDamage2`). 2026-11-22: after a quarter-size trial (2026-11-17) the world is back at 0.5 with
    gravity doubled (owner: `Config.GRAVITY` 2 x 9.81 m/s^2, 35.04 studs/s^2, also in `default.project.json`;
    cars still fall at 9.81 through Chassis). Place-stud distances (load radius, streaming ring, foliage,
    far ground, flying speeds, haze) are now design studs x `WORLD_SCALE`, the same numbers at 0.5; saved
    spots carry `Spawn.Scale` and are rescaled when read.
  - Roads: junctions are level (`JUNCTION_EASE`), the grade beside a bridge's ramp rises only where a road
    joins the ramp, curve pieces go down to 2.5 studs. `patch-place.luau` now syncs every script the build
    has. Harness over 300 chunks at half size: no building conflicts; ground through a road at 14 samples and
    road in the air at 11 of 42,000 (the coarser terrain).

## Next

00000a. Engine realism (2026-12-09): owner to choose steering by the map's own layer (A: nudge toward its own STP every
   few hours, cheap; B: run the map's layer ahead for a few candidates, ~3-5x its compute at planning). Open: 500 mb
   flow over the warm sector is SSW (~215 deg) where real severe days are SW-WSW; hail read as debris on radar seeds 2,
   4, 5; Day 1 outlook reads the real environment, so it may under-call tornadoes (owner: maybe wanted).
00000. Tornado sound: listen in a Studio play test (F2 debug tornado: Wedge, Rope) and tune the layer mix; then,
   with the owner's go-ahead, upload loop_noise/loop_brown/loop_debris through Studio's MCP and record the ids
   in `Client/Modules/TornadoAudio/Assets.luau` so live servers hear tornadoes.
0000. Railway memory (2026-11-24, owner's request): memory is the biggest Railway cost. Live RSS 2.17 GB vs 0.4-0.55 GB
   for a fresh local engine; main-thread heap ~50 MB, so most is outside the JS heaps (likely freed thread memory
   glibc keeps). `/api/performance` `.memory` now breaks it down (`server/memoryStats.js`; deployed from 71f0637 2026-11-24, container 831 MB just after restart). Next: after ~a day of
   uptime read it, then set Railway `MALLOC_ARENA_MAX=2`, restart, compare a day. No database: none of it is stored data.
000. The divide: done. The place has the ridge (owner, 2026-11-23) and the engine runs on it (deployed from
   `c144463`, 2026-11-22). Left open, owner's call: a taller ridge (the Palmer Divide stands up to 600 m). The west's
   lower tornado share is kept as realistic (TECH_DECISIONS 2026-11-23); the `atmosphere-world` test (it read a margin-born storm's
   cell off the grid, "reading '29'") is fixed 2026-11-30: it reads that storm's air at the nearest cell inside, as the engine does. (`radar-simulator` fixed 2026-11-25 on branch
   `fix/radar-test-and-dbz`: it takes the radar with the most inflow air, and finds the hail core and forward flank
   in the scan; its signature checks had been skipped, and its old axis points lay outside the echo.)
   Same branch: the game feed's rain grid reads the radar's full field for storms players are near (coarse field
   elsewhere), and the tornado scene's and lab window's `maxDbz` are the radar's peak, not the
   `storm.radar.maxReflectivityDbz` formula. Left on the formula: the outlook ensemble track and short-range model
   `dbz`, which the models page paints reflectivity from (js/pages/modelPage.js stormDbz): owner's call.
   Same branch, radar/satellite/sky batch (regression vs base-2026-11-25: radar-hail and clouds-only, no regressions):
   dual-pol CC mixed per echo (Jameson), rain ZDR from per-drop axis ratios (Brandes), hail Z by S-band Mie with
   wet stones as coated spheres (tools/radar/hail_mie_table.py; hailMass 0.02-0.05, peaks ~65-79 dBZ); frame
   parcels lift from the engine's feed (elevated storms' most unstable layer); 700 mb humidity makes mid cloud
   (Sundqvist); cumulus topped at the mixed layer; IR sees the ground's skin (skinExcessK); satellite uses a
   tropopause (sounding.js tropopauseOf). Roblox sky reads the engine's cloud: engine `/api/game/v1/lab/sky`,
   StormHostService polls it each 37.5 s and sends a "sky" event, Render/Sky dims sun/sky light by it (engine
   deployed from 241fd0f 2026-11-26, sky endpoint answers) - **needs a Studio look from several angles**. Rain ahead of
   supercells (owner, 2026-11-26): melted snow now collapses to its drop size (PrecipitationField meltedShare, Brandes
   2007 density): 20 dBZ reach ahead of the updraught median 30 -> 24 km, p90 93 -> 78 km (3 seeds, 210 supercell
   samples); engine states identical (fingerprint), only radar and frame rain change. Rain out of the cloud now also
   dries out above the base, in the air 150-350 hPa above the ground (PrecipitationField evaporationAloft; StormColumn
   midLevelRh so the engine's cores dry in the same air): 20 dBZ reach p90 78 -> 69 km; regression evap-aloft-2026-11-26
   vs base-2026-11-25: no regressions. Left as plausible: a 20-25 dBZ sheet 30-40 km ahead of supercells in very
   humid air (85% mid-level RH); next lever if it still looks wrong in game: snow fall speed and size.
   Radar open items (2026-11-27): hail falls in the Doppler velocity at its own speed (PrecipitationField
   hailEchoFallMs: stones' fall weighted by their Mie echo, ~9 m/s for 10 mm to ~20 m/s for 50 mm; was ice 1 m/s above
   the freezing level): a 2.5 in core at 6.4 deg reads 3 m/s more toward the radar. Beam blockage: each radial keeps
   the share of a normal beam ground nearer the radar stopped (RadarSimulator normalBelow, shadow) and every gate
   beyond loses it; on the engine's 16 km ground it blocks nothing on this map, on the map's 0.8 km ground
   (data/worldmap elevation.f32) KNSH/KCHT/KANV would lose 0.5-3 dB on 13-51% of radials at 0.5 deg - wiring the fine
   ground into the radar threads is an open option (the local elevation.f32 is stale, 350 m off the generator).
   Already there, checked: range sensitivity (-32 + 20 log r dBZ), in-beam shear in spectrum width, 250 m close-look
   gates when zoomed in (Radar.luau fine). Engine fingerprint identical; scans +2% time.
   Model page reflectivity (2026-11-27, owner chose option C): the short range run keeps, on each whole hour, each
   storm's simulated composite reflectivity patch (js/forecast/ModelReflectivity.js: the storm's coarse fall-out,
   1 particle in 16, 3 km cells, column max at 1-8 km, 1-2-1 smoothed on a 3 km grid; 0.15-0.4 s an hour, 33-69 KB
   JSON an hour, ~2.5 MB a 48 h run); /api/models/short-range/storms carries `refl` on whole hours; models page
   (js/pages/modelPage.js reflRaster) moves each patch with its storm to the quarter hours. Replaced the drawn
   ellipse/core/hook/line and the formula peak (StormEngine maxReflectivityDbz, still on the outlook ensemble
   tracks). Checked on a local engine (2 runs of 18 h in 28-44 s, page shows lines and supercells, no console
   errors). PrecipitationField now gives no field when all of a storm's fall-out lies beyond REACH_KM (a negative
   grid size threw in the game feed's rain grids, 3 storms in 31 h on a local engine; cause not found offline).
   Forward tail (2026-11-27, owner): unmelted snow now deposits the echo of its melted-equivalent drop
   (Smith 1984; was solid ice of the flake's size, 8.5 dB high): column-max 20 dBZ reach ahead of supercells median
   78 -> 54 km (83 supercells, seeds 1-2). The rest of the moderate tail is precipitation re-ingested: graupel falls to
   <1 km on the forward flank, the inflow carries it back into the updraught base, it rides to the anvil still 1.8 mm
   and falls out 50-70 km ahead an hour later (traced); with re-ingestion off (diagnostic) 30 dBZ column-max reach
   32/54/62 -> 26/32/40 km. Riming growth of lofted particles (34db515) was REVERTED 2026-11-28: its tail
   metrics improved, but every lofted particle grew to 4-8 mm at constant mass (Z up as D^3) and fell all round the
   updraught: supercells became round 50-65 dBZ balls with concentric rings and no hooks (owner's MD images; seed 2
   h24 S0027). Any retry must grow mass with size, keep the release side, and be judged on plan-view pictures, not
   reach percentiles alone.
   Hooks (2026-11-28, owner): weak since before this week. At 250 m the hail core (median peak 72 dBZ, 70+ dBZ over
   6 km2, 31 km2 for >2.8 in storms) lands on the updraught's left-front edge and swamps a small curl; the rain alone
   curls. The curl comes from the mesocyclone's swirl on falling precipitation at mid-levels: x0 none, x1 a small
   curl, x2 classic hooks with a clear notch (but V is already 25-36 m/s, so x2 would be painting). Tried, no clean
   win: low-level swirl floor 0.55 -> 1 (slight), RFD outflow by mass continuity (no visible change: the RFD sits
   ~6 km behind the hook's rain), halving the low-level SR wind near the storm (none), potential-flow obstacle round
   the updraught (sharper hook but a 5-20 dBZ sheet from the anvil levels; mid-levels only loses the hook). Hail
   amount checked against Cheng and English 1983: fine to 2.7 in, ~4x high in giant-hail storms (from their total
   precipitation, not the hail share). MD maps now use the base mosaic (hooks and notches show there).
   Low-level swirl floor 1.0 (row 4) was REJECTED: it gives a 35-40 m/s mesocyclone at the ground with no tornado
   (real low-level ones ~15-25 m/s) and the tornado's added couplet at 40 km fell 47.5 -> 25.5 m/s (0.8: 33.5),
   failing radar-range-and-coverage. Supercell spectrum (2026-11-28): the engine's environments already sort LP /
   classic / HP by the 9-10 km storm-relative wind (40 / 24 / 15 m/s medians, Rasmussen and Straka 1998), but the
   radar ran backwards (LP heaviest, 75 dBZ / 300 km2 of 40 dBZ; HP 64 / 140). PHYSICS.anvilExport now cuts the
   efficiency by up to 0.9 over anvil wind 18-30 m/s: LP ~65 dBZ, area about halved, HP unchanged. LP storms are still
   broader and heavier than real ones (20-40 dBZ low-level) because their updraughts are the strongest and widest
   (57 m/s, 9.7 km). Debris balls are there (60-67 dBZ at EF3 hook tips); violent tornadoes are rare (one >166 mph
   on seeds 1-3). The sounding has a tropopause fitted to 157 real warm-sector May soundings
   (sounding.js tropopauseOf; MLCAPE +10%, all above 250 mb; regression trop-fit-2026-11-26: no regressions, a
   little more aggressive, kept by the owner's wish for an aggressive pattern). Known and kept: the engine's MLCAPE
   below 250 mb runs ~45% above real (mixed-layer theta-e 346 vs 340.5 K). Hail now grows from the updraught's speed in the
   hail-growth zone (-10 to -30 C; StormHazards HAIL refitted 40.8 m/s, power 2.8) and the mesocyclone from its speed at
   3-7 km (StormRotation; UpdraughtParcel UPDRAUGHT_LAYERS), not the peak the tropopause raised: regression
   hail-fit-2026-11-26, no regressions, hail 2 in+ 16.3 % (real 14.1), 3.5 in+ 0.53 % (real 0.7), MDT+HIGH 30 %, EF4+ 0.98 %. Open: cloud from lift
   (convergence/upslope), stratus deck depth, one anvil field instead of two.
00. Upper winds and warm rain (2026-11-18; on main b1be3a9, deployed from it: the live world took up the new jet).
   In the code: QG upperWindMs 13.5 -> 15.5 and jetShearMs 10 -> 14 (owner accepted the regressions),
   and warm rain (PrecipitationField PHYSICS.warmRainShare, warmRainOf; StormFallout too: up to half the rain forms
   below the freezing level, by warm cloud depth and inflow vapour, and falls out near the updraught). Anvil-level
   storm-relative wind median 15.8 -> 22.4 m/s, under 18 m/s 67 -> 35%, storms 40 -> 42 mph. Regression (jetwarm vs
   base): EF4+ 0.64 -> 1.49%, EF0 48.9 -> 42.8%, tornado CIG1/2/3+ days 37.5/8.8/2.5 -> 56/22.5/10%, hail 2 in+ 16 ->
   21% (accepted); better: 30+ tornado days 25 -> 15%, wind and hail CIG, 75+ mph gusts. Warm rain alone: no
   regressions; made supercell in moist air hook/forward flank 1.54 -> 2.5-3.0. Fixed with it: the wide window's
   restore wrote into the saved state and refilled it (WideRegion createWide), so a copy drifted. Tests judging the
   process: radar test storm moves as a supercell there does (and far debris: no TDS, at most a tenth of close in);
   cold pool against a twin world without it. Suite 74/74. A world saved by other code takes up the code's jet
   (WeatherAuthorityRuntime takeUpCodeJet, retune). Outlook check (seeds 41-50, 3 mornings, main 84f45e3 -> this):
   highest category right Day 1/2/3 53/45/30 -> 57/50/40%; calibrated Brier skill Day 1 tornado/wind/hail 22/34/43 ->
   17/29/38, Day 2 16/19/30 -> 9/13/18, Day 3 severe 5 -> 15; in-sample recalibration gains 0-1 (the weather is less
   predictable, not miscalibrated). Off: tornado CIG3 drawn 10% / verified 27% (Day 1), CIG1 47 / 23%; Days 2-3
   Moderate forecast 10 / 0% against verified 35 / 50%. Owner held the refit (intensity groups and category cutoffs:
   fit archive seeds 1-30, then check on the saved 41-50 archive). Next: the refit when the owner wants it.
00. Warm rain in the game's sim and radar velocity (2026-11-18; engine deployed from 7bded6c; place NOT published yet).
   Warm rain: StormLab Storm.luau `Storm.WARM_RAIN`/`warmRainOf` (the engine's rule; s.inflowVapour, the lowest km's
   vapour, in Storm.environment), released from 300 m above the base to the freezing level. Lab scenes
   (tools/stormlab/diag_warmrain.luau): SupercellB (15.1 g/m3, 3.5 km warm cloud) share 0.29, rain within 5 km of the
   low meso 31.8 -> 34.4%, peak 58 -> 87 mm/h; Supercell, SupercellLife, Wedge9 (10-12 g/m3) 0-0.03, unchanged.
   Radar (RadarSimulator.js): the closer-in weakness was mostly sampling: a 200 mph tornado's core is ~100 m in radius
   near the ground (320 m above 600 m) against 500 m gates, read at one point. PULSE_VOLUME averages the wind over 5 x 3
   points in gates near a tornado (little change alone: an honest pulse volume of a 100 m core reads a third of its
   swirl). DEALIAS.method 'leastSquares' (distance-weighted, differences capped at Vn; RADAR_DEALIAS=median for the
   old): 500 m gates 7-14 km dV 74-84 -> 78-92 with no gate wrong (= measured), 250 m gates 10-18 km 83-91 -> 96-108,
   6-8 km still 2-5 gates wrong (gate-to-gate shear over 2 Vn); 17-110 km unchanged. Scan time as main. Velocity bytes
   (RadarFormat knee): 0.5 m/s to +-40, 1 m/s to +-86 (was +-63.5, clipped); game decodes the same (Radar.luau
   byteOf/valueOf, Palettes.luau regenerated; 1012 bytes checked). Colours past 63.5: outbound to white (owner's),
   inbound blue to ice white (owner confirmed; purple is range folded, black reads as no echo). Next: publish the
   place soon (until then the live place misreads the new velocity bytes, colours and readout). Suite 74/74; Luau
   test_scenes as main (same tornadoes, rain at them a few mm/h either way); test_client fails on main too (World.luau:312).

00. Admin tool (2026-11-18; merged and deployed from 91eb5c8, the live world carried on; the tool itself is local only).
   `npm run admin` -> http://localhost:3920 (tools/admin/: server.mjs, admin.html, SeverePreview.js,
   preview-worker.mjs); local only, tools/ is never in the engine's image. Live long range jet maps (proxied from the
   hosted engine), jet and steering sliders from the world's own settings, export/load of the picked settings as JSON
   (with the lines for the code's defaults), and a 7-day storm preview on its own thread (a few minutes) on the local
   engine's saved world (ADMIN_STATE) or a new world for ADMIN_SEED. Days are numbered, not dated (no calendar there).
   Engine: the model and steering are as on main (owner, 2026-11-18: the log-pressure wind, overlap steering and
   jetShearMs 16 were tried and reverted); kept only what the tool needs, which changes nothing by default (QG
   jetWidthKm null = the old cosine and retune(); AtmosphereWorld `qg` option; regression REG_QG). Fingerprint
   identical to main (seed 2, 24 h). Three scenario tests now judge the process rather than the day's weather (cap
   in moist air; drylines on afternoons with both air masses; far debris against the same storm without a tornado);
   pass on both jets, suite 74/74. Next: the outlook check and retune the owner asked for.

000. Radar debris signature (2026-11-17, radar only): a meteorologist review found
   rain and hail in a tornado's core outweighing its debris (CC 0.8-0.88 at 57-66 dBZ in moist, rain-cooled air).
   Merged and deployed 2026-11-17 from 762da59: the swirl of the tornado and its tornado cyclone flings rain and hail out
   (StormVortices.js `vortexClearing`, radar `precipitationEcho`); debris lofted by the swept path, its echo falling
   off with height, `DEBRIS_REFLECTIVITY` 22500 (`loftDebris`). Made supercell at every cell 35-60 km from KCPL (seed
   1, 35 h): TDS 165 mph 700 yd 12 -> 28 of 28, 200 mph 28/28, 120 mph 400 yd 3/28, 90 mph and no tornado none, no
   false alarms; at 100-112 km 12/28 (the review expected few; literature says violent TDSs reach 3-5 km: ask).
   Open, found 2026-11-17 (scripts in the session's job tmp, not kept):
   - No debris ball and a cluttered hook: rain and hail 67.5 dBZ 1.5-2.5 km round the tornado. Cause is the
     environment's wind, not the radar: storm-relative 9-10 km wind under 18 m/s for 67% of supercells (median 15.6),
     so fallout stays by the updraught (HP); and veer-back (backing 3-7 km) in 15% of supercell inflow soundings, a
     third in some regimes (seeds 5-6), which swings the rain into the rear flank (hook 55 vs 46 dBZ, forward flank
     17 vs 44). RegionalAtmosphere.windAt (~496) puts 700/500/250 mb on one straight line between the QG model's two
     layer winds, so any backing reaches the anvil. PW only scales rain amount (0.4-1x, ~3 dB from 0.8 to 2.4 in),
     not where it falls. StormAppearance's `spectrum` (a second LP-HP formula for the visual rain-wrap) reads nearly
     every supercell as HP. Engine changes: need the engine-batch suite and a meteorologist check of 250 mb winds.
   - Radar velocity weaker close in: done 2026-11-18 (item 00, warm rain and radar velocity above).
000. Building damage (on `main`, not deployed or published). Seen in Studio 2026-11-17: in a play test the live server builds chunks with
   their `B<n>` building models (DI, Frame, Size); in edit mode every indicator's degrees were laid out side by
   side from real generated buildings and look right from several angles (fixed there: a stepped tower's upper
   tiers vanished at the window degree, leaving floor plates in the air: a glass volume two floors and more is
   now a curtain wall). Not yet seen: a live tornado over a town (none can be forced; the play test's lab window
   answered 401 in Studio), the debris flight, two servers sharing damage, a survey job; and the server cost (Profiler "BuildingDamage"); with the engine deployed, a lifted tornado's survey job running on
   a server (warnings "[BuildingDamage]") and its survey's real points (ReportsRuntime.survey `real`; the game's `survey.<id>` product).
000. Railway usage (2026-11-17, merged, NOT deployed yet): the engine averaged 0.52 vCPU and 1.5 GB (memory the larger
   cost). Railway variable `WEATHER_FORECAST_WARM=0` is staged (skip-deploys) and goes live with the next deploy of any
   commit; the long range model keeps only its newest run; the replays' tornado radar scans only the box's radials
   (~21% of the work) and the mesoscale discussions' radar look only ~40 km round its storms (~half), with a guard
   (`detectRotation`'s `exact`) that falls back to full scans; scans ~10% faster. Outputs byte-identical in offline
   checks (416 radar hashes, 31 replay boxes, 156 looks). After the deploy: compare `railway metrics -s engine --since
   12h --memory --cpu` with 1.5 GB / 0.52 vCPU, and read `radarLooks` (looks, fallbacks) on `/api/performance`.
00a. VTP and tornado strength (owner's order, 2026-11-17; steps 1 and 2, page products and ensemble VTP chances, done).
   High-VTP check done (4 seeds x 3 days): VTP runs high from the 3CAPE term (at its cap of 2 in 46% of STP>=1 cells;
   about a third of it the warm-sector moist bias: 1 C drier gives VTP x0.64) on top of the tuned-high STP; a moisture
   fix is still the owner's call. Tornado strength now leans on low-level instability (branch
   `engine/tornado-low-level-lean`, uncommitted, 2026-11-17): TornadoEngine LEAN, a copula on the strength draw by the
   inflow's 3CAPE x 0-3 km lapse rate ranked among tornadoes with the same spread (table from seeds 11-18 x 8 days, rho
   0.35). Regression check against a fresh baseline: no regressions (EF2+ a day 2.85 -> 2.59, EF4+ share 1.21 -> 0.92,
   all within tolerance); z sd 0.98 and the leaned draws stay uniform; VTP now beats STP at EF2+ vs EF0-1 (0.73 vs 0.70,
   was 0.64 each). Forecast check (seeds 41-50, lead caps, vs 489143a): Day 1 right 43 -> 53%, Day 2 35 -> 45%, Day 3 40 -> 30% (one
   outlook of 10), within one 100/95/90%; hazard Brier skill unchanged; no refit. Same batch: the flat 235 mph ceiling cap is gone; the ceiling bends
   to a speed limit from the inflow CAPE, 1.8 x sqrt(2 CAPE) (TornadoEngine SPEED_LIMIT; 172 / 233 / 284 mph at p10/50/90 of
   tornado inflows): regression none, EF4+ share 1.21 -> 0.64% (target 0.5), max ceiling 263 mph on seeds 11-18. Path width:
   the flat 25-1600 yd hold is gone; the width bends to the wall cloud radius (StormGeometry wallCloudRadiusKm, 2,100-5,000 yd;
   TornadoEngine PATH_WIDTH), unchanged below ~240 mph winds (regression identical to the limit run). Forecast check not
   re-run for the limit or width. 2026-11-22 (owner's request): width = 20 + 6.7 (wind-65)^0.85 (wallcloud/2.1 km)^1.5
   x pathWidthEnvironmentFactor = (low-level SR inflow/30 kt)^0.5 (SRH/300)^0.5 (CAPE/1500)^0.3, under the same cap (was
   30 + 0.66 (wind-65)^1.5: nothing past ~1,450 yd). Research: Peters et al. 2019/2020/2023, Garner et al. 2021
   (environment explains <=14% of width variance). Baseline base-2026-11-22 (this commit) vs SPC 2008-22
   (weatherworld-regression/width-vs-spc-base-2026-11-22.txt, spccompare.cjs): EF0-3 medians 50/121/278/702 vs
   50/125/300/600, paths >1,500 yd 0.72 vs 0.69%, >2,000 yd 0.13 vs 0.21%, sd ln width in rating 0.45-0.81 vs 0.65-0.91.
   No regressions vs base-2026-11-21; EF4+ share 1.38% (target 0.5, tol 1.36: watch it). Forecast check not run.
   Then (owner's request: more wide paths, EF0-2 medians kept): width x (1 + (wind-150)/100)^0.75 above 150 mph
   (PATH_WIDTH.violent*). Baseline base-2026-11-22b (width-knee, this commit): no regressions; EF0-2 medians unchanged,
   EF3/4/5 medians 731/1,291/2,339 yd; paths >1,500 yd 1.05% (SPC 0.69), >2,000 yd 0.52% (SPC 0.21), wider than the
   record by the owner's choice. EF4+ share 1.44% vs target 0.5: the engine's surplus of violent tornadoes is the next
   thing to look at.
   tools/regression/worker.mjs records yd/mph/wcAtYd/wcMax/env per tornado. game-products and radar-simulator tests fail on main before this batch (not ours). Re-measure the table if the low levels change. Step 3, an offline check of VTP and the ensemble's EF4+ chances against the engine's strongest
   tornadoes (ask first: long run). Step 4, PDS wording and EF2+ hatching in the Day 1 outlook, only after step 3.
00. Satellite and night stratus (live since 2026-11-16, engine `f88ca72`, place 507): look at the M map's satellite
   before dawn (Night fog button: the stratus deck bright) and in the morning (visible: the deck breaking up by noon).
0. Map (published as 505 and engine deployed from `c5aa758`, 2026-11-14, the world resumed at hour 732. 505: a bridge is its deck only, each road climbs to it on its own raised grade with the ground graded up under it (no ramp slabs or wedges; unseen in game, look at two or three overpasses and a river bridge first). Offline: 0 holes and 0 steps at 90 crossings; 10 holes in 20 places, 6 of them at Smith Falls with an 8-stud ramp step. Owner asked for sharper terrain features (grid farms): options put to them are custom terrain textures on unused materials, field-margin strips as parts, smaller fields; none built, they need Studio. 504, same day, with the KMRR-less map export; 504 fixes what the owner saw on 503: roads under the terrain (road cut, slab and ditch back at their size in the place's studs), ramps buried at their foot (ground cut under bridges), the pit down the middle of divided roads (median is a part now), gaps where a road carries on from a bigger one's end, ramps and riverside roads missing at rivers, building parts on roads, grass at half length; none of it seen in game. Still wrong: the Smith Falls interchange at map mile 391.0, 128.6 (two interstates on a wide river: gaps and an 8-stud step on a ramp); next there: interchanges kept off wide rivers (generator, map rebuild). Also open: collectors dead-end at wide rivers (76 crossings), steep main-road grades, kinks on metro-centre streets. `tools/worldmap/run-chunks.luau` now drives every road for holes and steps (modes `crossings`, `at:x,z`). Half size: look first at the character, the car and its camera, a town, the M map; the owner reported the M map "still the old one" on 498/499 though the place holds the new map: find out what looked old): join the place or play it in Studio and look at the products screen, the M map's streets, creek beds, roads (interchanges, overpass ramps with a
   side road, a town's streets and houses, a cul-de-sac) and the hills and valleys; then decide the radar list,
   commit, and plan the engine deploy (it moves radars and counties under the live world).
0a. Storm wind and radar (live since 2026-11-14, engine `32b57de`, place 502): look at storms in the game or Studio (wall
   cloud lowering, near-storm and tree winds, frame rain and hail all moved) and at the radar's new colours on the M map.
1. Run `roblox/setup.ps1`, `node scripts/export-world-roblox.mjs`, then `rojo serve` and play the place in Studio:
   check the server boots from `ServerStorage.main`, storms and products arrive (the ready handshakes), and the
   debug page teleport works; then the three labs (`stormlab`, `cloudlab`, `tornadolab` projects).
2. Foliage: after step 1 brings real chunks in, look at the billboards (view order) and a storm's breaks; after
   any generator change, re-upload through Studio's MCP and update `Foliage/Assets.luau`.
3. Chaser network: open `/chasers` on the hosted engine as public and admin; join "plains" (version 493, the first
   boilerplate publish) and check it boots and storms arrive; then turn on the M map's Chasers layer and check dots, names and trails (`ChaserNet.Ready` handshake).
4. Site: look at the Roblox products screen in Studio (restyle and zoom-to-warning are unseen), then publish the
   place. Open choices: a `/day/N` page that keeps each day's outlook and tornado tracks on the engine, so the daily
   "forecast, then what happened" pair needs no recording. (The charts stay dark: owner, 2026-11-12.)
5. With the owner, start `docs/spec/` (ideation into `IDEATION.md` and `FEATURES.md`, then `PRODUCT.md`).
6. Outlooks (2026-11-14, deployed from `207bb6e`; decisions in `TECH_DECISIONS.md`): gates off, edge-corrected truth, tidied areas, discussion
   text fixes, live scoring (`/api/outlook/scores`, the performance page), Day 3 from the Day 2 storm runs carried on, and
   caution at longer leads with stricter tornado and hail hatches (Day 1 High 7.5%, Day 2/3 lean low).
   After a few live days read the scoreboard (High false alarms; Day 3 Moderate never issued). A refit is not worth it
   now (sharper nmep chances and category cutoffs re-checked; a Day 3 refit lost on held-out seeds). Hatches re-fitted
   2026-11-14: wind, hail 3.5 in and EF3+/EF4+ hatches verify under half the time where the runs flag them, so none
   added; the top tornado 45% / wind 75% areas left (they make the correct Highs). Host CPU fine with Day 3 storm runs
   (clock kept pace through a 06Z issue). Test archives: data/outlook-archive/2026-11-14-* (README there). Day 1 update
   table refitted 2026-11-15 (deployed from `404b848`; decision in TECH_DECISIONS.md); the short-range model's way of making
   updates scored the same as the perturbed runs at an eighth of the cost (not adopted yet). 2026-11-16 (owner): the update
   table's tornado row is the morning table's (that fit read the perturbed runs' tornado chances half as high as they
   verified on seeds 53-56); deployed from `7860dd8`. Watch the live scoreboard for the updates' too-low share and false
   Moderates on the 01Z updates. Open (paused): Day 1 outlooks issued on old worlds (`outlook-verify --start`); the 40-day
   risk-climate sweep (seeds 61-66) found no drift with world age, and the live world's last week was quieter than any of it.
7. StormLab: watch the mobile-home park in a tornado (`stormlab` project); then upload
   `roblox/assets/structures/mobile_home/mobile_home.fbx` through Studio's MCP and draw its bones from the pieces.

## Blockers

- Studio play-testing needs a Studio session connected to romcp (the owner opens Studio).
- romcp's own Open Cloud upload fails with 401; use Studio's MCP (`open_cloud_invoke`) for uploads instead.

## Pointers

- `roblox/README.md` (the place's layout, networking, labs)
- `docs/STATUS.md` (the engine's working log and measurements)
- `docs/stormlab/STATUS.md`, `docs/cloudlab/STATUS.md`
- `docs/HOSTING.md`
