# Ideation

The full record of what WeatherWorld is meant to be, in as much detail as ideation produced. It does not need to be tidy. This document captures intent and is the authority on what the owner meant. Specs summarize it. When a spec and this document disagree about intent, either the spec is wrong or the question goes to the owner.

<!-- Conventions
  - Tag every passage that describes a feature, guarantee, or experience bar with its
    FEATURES.md ID in square brackets at the start of the passage, e.g. [CAP-07].
    A passage may carry several tags. Every row in FEATURES.md has at least one
    tagged passage here.
  - Mark decisions inline as (settled), (tentative), or (open). Only the owner settles
    anything.
  - Keep the reasoning, not just the conclusion: why an idea matters, what it
    protects against, what was considered and rejected. Specs are written from this
    reasoning.
  - After scoping, append to this file instead of rewriting it. New ideas get new
    sections and new FEATURES.md rows with a blank Scope.
-->

## Game modes (2026-11-17)

[MODE-01] The current shared world becomes the sandbox mode. Other modes sit beside it to keep players engaged in
other ways: the shared world is realistic, so some days are quiet, and it makes tornadoes less often than games
like Twisted. (owner, tentative)

[MODE-02] Parked for later (owner, 2026-11-17: "keep the other ideas for later"). Agent proposals, all (open):
- Intercept Challenge: 10-20 minute rounds dropped in near a storm shortly before it makes a tornado; scored on
  view, video, a probe in the path, and getting out safely.
- High Risk Day: a weekly event where every server plays the same top outbreak day, with a leaderboard.
- Historic Days: replay the shared world's own big days (ReplayArchive keeps them for two days now).
- Forecast Desk: issue the outlook, watches and warnings, then get scored against what the engine does.
- Damage Survey: walk a tornado's path, rate damage indicators, compare with the engine's EF rating.
- Sandbox extras: a "when to play" calendar from the Day 1-3 outlooks; player roles (forecaster, spotter,
  chaser, surveyor).

[MODE-03] How modes other than the sandbox get busy days without painting (agent proposal, open): search engine
seeds offline for active and instructive convective days, keep them as a library, record each day's storm stream
once and play it back on instanced servers. Every storm is a real engine run; the mode picks the atmosphere, it
never forces a tornado. Instanced servers may skip quiet hours (start shortly before initiation).

## Campaign (2026-11-17)

[CAMP-01] A campaign, with the tutorial mixed into it rather than separate. (owner)

[CAMP-02] Difficulty levels from easy to hardcore. Easier levels give the player more products than harder ones.
(owner)

Agent proposal for how chapters work (open; the owner has not decided any of it):

[CAMP-03] Each chapter is one library day (MODE-03) and teaches one skill. Phases: briefing (the morning
outlook and what this chapter teaches), target (pick a target on the map before storms form; scored later
against where they formed), chase (drive, position, objectives), debrief (the day's radar loop with the player's
track over it, where the tornadoes were, medals). Quiet stretches can be skipped. Several qualifying days per
chapter so a replay is not the same day.

[CAMP-04] The tutorial is the first act: each chapter introduces one tool the first time it is needed (map,
radar, warnings, outlook, sounding, velocity). Experienced players can skip to act 2.

[CAMP-05] Difficulty sets what the player is shown and how forgiving the game is: Easy (every product plus
guidance), Normal (the products a chaser has), Hard (fewer products, radar a few minutes old), Hardcore (what a
1990s chaser had: the morning outlook text, warnings by radio, the sky; one life). Harder levels earn more.

[CAMP-06] Progression: medals per chapter and difficulty; career rewards unlock vehicles and instruments.

Draft chapter list (agent proposal, open):
- Act 1, Rookie (tutorial): 0 drive and the map; 1 first thunderstorm (radar, lightning, hail); 2 reading a
  supercell (wall cloud, inflow, RFD, FFD: photo objectives); 3 first tornado (isolated, slow, open country).
- Act 2, Chaser: 4 target day (outlook, sounding, mesoanalysis); 5 capped day (patience, one storm breaks the
  cap); 6 HP supercell (rain-wrapped tornado, velocity); 7 squall line (QLCS spin-ups); 8 night chase.
- Act 3, Veteran: 9 probe mission; 10 tornado through a town (blocked roads, aftermath); 11 High Risk finale
  (outbreak, many tornadic supercells, choosing storms).

## Hub, progression and co-op (2026-11-30)

The owner's decisions from 2026-11-30 are marked (owner). Everything marked (open) is an agent proposal the owner has not decided.

[HUB-01] The hub is UI only: menus, not a walkable world. (owner)
Agent proposal for what it holds (open): Campaign; Sandbox (drop in); Storm Lab; Co-op lobbies; Garage; Missions; Events; Profile (level, titles, achievements). A live strip from the game product feed (today's outlook risk, active watches and warnings in the shared world) gives a reason to drop into the sandbox now.

[HUB-02] [CAMP-04] When a player first joins, they are sent into the campaign. Its opening mission is the tutorial. (owner)

[LAB-01] The storm lab runs on one-player servers. (owner)
[LAB-02] The storm lab has its own tutorial on how to do a sounding. (owner)
[LAB-03] The storm lab is open to every player, at any level. (owner)

[PROG-01] Players have levels, and levels unlock titles. (owner)
[PROG-02] Experience comes from many kinds of play: driving to new locations, achievements, missions, chasing storms, reviewing damage, disaster relief, warning on storms, and more. (owner)
[PROG-03] Levels unlock new vehicles and vehicle configurations, which are then bought with in-game money. For example, at level 5 a player can unlock a hail cage for their pickup truck, which costs X dollars. Better vehicles take better configurations. (owner)

[GAR-01] The player garage is reached from the hub. Players equip and configure their vehicles, probes and other gear there. (owner)
[GAR-02] Players can unlock blueprints that give specific configurations. (owner)

[COOP-01] Co-op teams sharing one vehicle are encouraged. (owner)
Agent proposals (open):
- Seat roles: driver; navigator (map and radar, sets route waypoints that show on the driver's screen); nowcaster (radar and velocity, files spotter reports and warning calls); photographer or spotter (photo and video objectives from a window); probe deployer (from the bed, at the stop).
- The driver cannot read the radar while moving. A solo chaser has to pull over to look, which a crew does not, so crews chase better without being forced.
- Crew XP: a bonus for a full crew, plus role XP for each seat's own work.
- Vehicle seat count is a configuration choice: a crew cab or a van trades armour or fuel for seats.
- Crews have a name and livery; vehicles in a convoy share a radio channel.
[COOP-02] A party leader makes a co-op lobby, like Dungeon Quest's system. (owner)
Agent proposal (open): the leader picks the mission, the difficulty, the player cap and public or friends-only. Others browse open lobbies in the hub or join by invite. The leader starts the run, and the party goes to one reserved server.

[FUEL-01] Running out of gas must not strand a player: being stranded is boring. (owner)
Agent proposals (open):
- Warnings at 25% and 10% that mark the nearest open station on the map.
- On empty the vehicle limps at reduced speed to the nearest station instead of stopping.
- Call a tow: a short fade, then you are at the nearest station, paying money and losing some time. Never XP.
- A crewmate or convoy partner can refuel you from a jerry can (a garage item).
- Fuel range is a vehicle stat: armoured vehicles burn more, a trade-off in configuration.
- After a tornado hits a town, its station may be closed, which ties fuel to damage and relief.

[SMIS-01] Sandbox missions are unlocked by visiting a location and by level. (owner)
[SMIS-02] Sandbox missions can be co-op. (owner)
[SMIS-03] Sandbox missions can be specific to an event. (owner)

[MODE-04] A player dropping into the sandbox starts at their last location. (owner)
Agent note (open): if that spot is now inside a tornado warning or a damage path, start at the nearest safe road. A first sandbox visit needs a starting point.

[MODE-05] A player selects a home town, and it is their sandbox start point. (owner, 2026-11-30)
[PROG-04] A home town gives multipliers for its region, so chasing at home is more enticing. (owner, 2026-11-30)
Open questions for the owner: what the multipliers apply to (XP, money, or both); how big "its region" is (the town's place, or a wider area); whether and how often a player can change their home town, and at what cost.

[MODE-06] [MODE-04] If a player's last location is unsafe when they drop in (inside a tornado warning or a damage path), they start at the nearest safe road instead. (owner, 2026-11-30: adopted the agent proposal)

[PROG-04] [MODE-05] (owner, 2026-11-30) The home-town multipliers apply to both XP and money. How big the home region is will be decided later. Changing your home town costs Robux.
