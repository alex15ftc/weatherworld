# Features

Every feature, guarantee, and experience bar from ideation, one row each. This file is the index to `IDEATION.md` and the checklist the product is measured against. A goal names which rows are in scope and is finished when its journeys work; each row in scope must hold on them.

<!-- How to use this file

  Rows
  - Add a row as soon as ideation names something new, and tag the IDEATION.md
    passage with the same ID.
  - A row is something a person using the product would notice missing, or a promise
    they could hold the product to. Write it as what that person gets, not how it is
    built. Mechanisms, field names, thresholds and schemas are detail: they stay in
    IDEATION.md, tagged with the row's ID, not as rows.
  - One idea, one row. When ideation returns to an idea, tag the new passage with
    the existing ID.
  - Item: what it is in the owner's words, plus why it matters when that is not obvious.

  IDs
  - Two levels only: an area prefix of 3-4 capitals, then a number from 01.
  - Never renumber or reuse an ID. A cut row keeps its ID.

  Kind
  - capability:      something a person can do or experience.
  - guarantee:       a promise the product keeps, such as privacy, correctness, or
                     what it will never claim.
  - experience bar:  how using it must feel, e.g. "a student never has to learn the
                     evidence model".

  Scope (set only by the owner)
  - (blank)          not decided. No spec work starts while any row is blank.
  - scoped           in this version, at the MVP form given.
  - deferred         a later version. Write "deferred, room" if SYSTEM.md must leave
                     space for it now.
  - cut              not coming.
  - merged           the same promise as another row. Item names that row, which
                     carries it. Set when the rows are reshaped after the spec.
  - detail           turned out to be detail of a contract. Spec names the section
                     that carries it. Set when the rows are reshaped after the spec.

  MVP form
  - "full", or one line describing the smaller version being built (for example,
    "diet: desktop AI apps and browser only") when it is less than IDEATION.md
    describes. A scoped row built below its MVP form is a defect.

  Spec
  - The one section that owns the row, e.g. "capture.md Seal and receipt" or
    "SYSTEM.md Invariants". A section may own several rows.

  State (filled in during execution)
  - (blank)          not built.
  - built            the journey carrying it works, and an agent checked that
                     journey's acceptance itself, except items marked (the owner). Set in
                     the commit that makes the journey work. The owning spec section
                     or CURRENT.md says how to see it.
  - accepted         the owner saw it work, usually at a checkpoint. Only the owner sets
                     this.
-->

## MODE - Game modes

How players choose what kind of game they play: the shared sandbox and the modes beside it.

| ID | Item | Kind | Scope | MVP form | Spec | State |
|----|------|------|-------|----------|------|-------|
| MODE-01 | The current shared world is the sandbox mode | capability | | | | |
| MODE-02 | Other modes parked for later (challenges, weekly High Risk Day, historic days, forecast desk, damage survey, sandbox roles and calendar) | capability | | | | |
| MODE-03 | Modes other than the sandbox play busy days that are real engine runs, never painted storms | guarantee | | | | |
| MODE-04 | Sandbox drop-in starts at your last location | capability | | | | |
| MODE-05 | A selectable home town is the sandbox start point | capability | | | | |
| MODE-06 | A drop-in spot that is now unsafe moves to the nearest safe road | guarantee | | | | |
| MODE-07 | Changing your home town costs Robux | capability | | | | |

## CAMP - Campaign

A chaser's campaign, chapter by chapter, with the tutorial inside it.

| ID | Item | Kind | Scope | MVP form | Spec | State |
|----|------|------|-------|----------|------|-------|
| CAMP-01 | A campaign with the tutorial mixed in | capability | | | | |
| CAMP-02 | Difficulty from easy to hardcore; easier levels give more products | capability | | | | |
| CAMP-03 | Each chapter is one day that teaches one skill: briefing, target, chase, debrief | capability | | | | |
| CAMP-04 | The first act is the tutorial; experienced players can skip it | experience bar | | | | |
| CAMP-05 | Difficulty sets the products shown and how forgiving the game is | capability | | | | |
| CAMP-06 | Medals and career rewards unlock vehicles and instruments | capability | | | | |

## HUB - Hub

The menus a player uses between sessions.

| ID | Item | Kind | Scope | MVP form | Spec | State |
|----|------|------|-------|----------|------|-------|
| HUB-01 | The hub is UI only | capability | | | | |
| HUB-02 | A first-time player is sent into the campaign; its opening mission is the tutorial | experience bar | | | | |

## LAB - Storm lab

A one-player lab for building soundings and the storms they make.

| ID | Item | Kind | Scope | MVP form | Spec | State |
|----|------|------|-------|----------|------|-------|
| LAB-01 | The storm lab runs on one-player servers | capability | | | | |
| LAB-02 | The storm lab teaches how to do a sounding | capability | | | | |
| LAB-03 | The storm lab is open to every player | guarantee | | | | |

## PROG - Progression

Levels, experience, titles and what they unlock.

| ID | Item | Kind | Scope | MVP form | Spec | State |
|----|------|------|-------|----------|------|-------|
| PROG-01 | Levels with title unlocks | capability | | | | |
| PROG-02 | Experience from exploring, achievements, missions, chasing, damage review, disaster relief, warning on storms and more | capability | | | | |
| PROG-03 | Levels unlock vehicles and configurations, bought with in-game money; better vehicles take better configurations | capability | | | | |
| PROG-04 | A home town gives multipliers in its region, making home chases more enticing | capability | | | | |

## GAR - Garage

Where players equip and configure their gear.

| ID | Item | Kind | Scope | MVP form | Spec | State |
|----|------|------|-------|----------|------|-------|
| GAR-01 | A garage from the hub to equip and configure vehicles, probes and gear | capability | | | | |
| GAR-02 | Blueprints that unlock specific configurations | capability | | | | |

## COOP - Co-op

Playing together, in one vehicle or one party.

| ID | Item | Kind | Scope | MVP form | Spec | State |
|----|------|------|-------|----------|------|-------|
| COOP-01 | Co-op crews in the same vehicle are encouraged | experience bar | | | | |
| COOP-02 | A party leader makes a co-op lobby (like Dungeon Quest) | capability | | | | |

## FUEL - Fuel

Fuel without being stranded.

| ID | Item | Kind | Scope | MVP form | Spec | State |
|----|------|------|-------|----------|------|-------|
| FUEL-01 | Running out of gas never strands a player | experience bar | | | | |

## SMIS - Sandbox missions

Missions inside the shared world.

| ID | Item | Kind | Scope | MVP form | Spec | State |
|----|------|------|-------|----------|------|-------|
| SMIS-01 | Sandbox missions unlock by visiting a location and by level | capability | | | | |
| SMIS-02 | Sandbox missions can be co-op | capability | | | | |
| SMIS-03 | Sandbox missions can be event-specific | capability | | | | |

## Scoping Notes

<!-- Reasons, keyed by ID. Required for deferred and cut rows, and for any scoped row
     whose MVP form is smaller than IDEATION.md describes. Optional otherwise. One
     note may cover several IDs that share a reason. Agent recommendations and
     change proposals are marked "Proposed:" until the owner decides; replace them with
     the decision. -->

- [AREA-01]: [Reason.]
