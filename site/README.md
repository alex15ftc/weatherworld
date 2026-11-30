# The site

The engine serves one public website (`server/index.js`, addresses in `server/SitePages.js`).

| Address | Page | What it is |
|---|---|---|
| `/` | `home.html` | Today's outlook, what is in effect, ways into the tools |
| `/outlooks`, `/outlook/day1..3` | `outlook.html` | Day 1-3 convective outlooks |
| `/watches`, `/discussions` | `products.html` | Lists from `/api/products/feed` |
| `/warnings` | `warnings.html` | Map and list from `/api/warnings/active`; choosing one zooms to it and shows its details (`#key` in the address) |
| `/watch/N`, `/md/N` | `product.html` | One watch or mesoscale discussion |
| `/analysis` (also `/index.html`) | `index.html` | Ingredients map (mesoanalysis) and soundings |
| `/synoptic` | `synoptic.html` | Large-scale charts (analysis), drawn as model charts are; `?share=1` is the picture view |
| `/days`, `/day/<id>` | `days.html` | Day summaries: the forecast and what happened, as two pictures for posting. The public sees saved days; an admin sees recent days and saves them (`server/DayArchive.js`) |
| `/models` (also `/models.html`) | `models.html` | Short range runs and the outlook ensemble, on the game map (the short range model's large-scale view was taken away on 2026-11-30) |
| `/models/long-range` | `synoptic.html` | The 7-day model across the whole large-scale model (`?run=<init hour>`) |
| `/day/<id>/analysis`, `/day/<id>/synoptic` | `index.html`, `synoptic.html` | A day's replay on the mesoanalysis and large-scale pages: the hours `server/ReplayArchive.js` kept |
| `/chasers` | `chasers.html` | Chaser network |
| `/about` | `about.html` | What the site is, the clock, image use |
| anything else | `404.html` | Not found (status 404) |

The Discord bot links to `/outlook/dayN`, `/watch/N` and `/md/N`: keep them.

## Shared parts

Each page holds three markers that the server fills from this folder when it sends the page:

- `<!--site:head-->` → `head.html` (stylesheet, icon, `js/site.js`)
- `<!--site:header-->` → `header.html` (the menu, on every page)
- `<!--site:footer-->` → `footer.html` (document pages only)

Change the menu or footer here, once. A new page needs a row in `server/SitePages.js`, its file in the
`Dockerfile`'s `COPY` line, and a row in the table above (`tests/site-pages.mjs` checks the first two).

## Look

`css/site.css` holds the look, "Storm Glass", shared with the game's weather screen (`roblox/Client/Modules/
Products/Ui.luau`); the reasons are in `ai_state/TECH_DECISIONS.md` (2026-11-29).

- `body.doc`: every document page, dark. A night ground, glass panels (`.panel`, `.card`, `.group`), one cool accent
  for what is chosen or the next thing to do (`.btn--go`: one a panel), amber only to mark a forecast
  (`.forecast-tag`). Colour is otherwise the weather's (`.tag--HIGH`, `.tag--tornado`, ...), with its name beside it.
  Buttons are at least 44 px high; on/off choices are switches (a checkbox inside a `.group label` is drawn as one).
- The menu has six items: Today, Outlooks, Alerts (warnings, watches, discussions), Analysis, Models, Chasers;
  About is in the footer. The strip above it holds the world's clock and the admin sign-in.
- The map tools (ingredients map, upper-air charts, models) have a controls column (`.bench__side`) beside a chart
  (`.chart`) with a time bar under it (`.timebar`). The ingredients map offers its fields as questions
  (`js/forecast/fieldQuestions.js`, shared with the game), with every field still in a list.
- Soundings (balloons, admin points, model points) all open in one view over the page that fits a screen
  (`js/pages/soundingPanel.js`): skew-T, hodograph, the key numbers in plain words, then the full tables. The
  column is cleaned before it is drawn (levels without numbers, repeats and out-of-order levels dropped; dewpoint
  never above the temperature, and not drawn above the tropopause); CAPE is shaded from the LFC to the EL, CIN only
  below the LFC.
- `body.app` (engine status) and `body.tool` (chasers) keep their own layouts and take the header and palette.
- Type: Public Sans for text, Space Grotesk for headings, IBM Plex Mono for bulletins and times; all in `fonts/`
  (SIL Open Font License), so nothing is fetched from another site.

## Public and admin views

Some pages show more to an admin. The sign-in is in the top bar of every page and nowhere else (`js/site.js`:
the `WEATHER_ADMIN_KEY`, kept in the browser's localStorage so it lasts through deploys and new tabs; signing in or out loads the page again with the new role; a local
engine with no key treats this machine as admin). The server decides the role on every request.

- Large-scale charts (`/synoptic`, `/models/long-range`): the chart follows the game map east-west, so the
  box moves north and south; once the chart is dragged or zoomed with the wheel the view holds still and the
  map's box moves through the frames (for everyone; "Map" and "Whole model" follow it again). No page draws
  an arrow for the drift; its speed and the day's aim are told to an admin only (the server leaves them out of a
  public frame). The charts are drawn on a dark ground (owner's choice). `?view=public` shows an admin what the
  public is told; `?follow=0&cx=&cy=` holds the view on a place.
- Long range model (`/models/long-range`, the same page): a 7-day run from each 0600 UTC, every 3 forecast hours,
  without storms and with a timing error (systems reach the map early or late, more with each day).
- Severe weather charts on every large-scale page (CAPE, CIN, supercell composite, significant tornado parameter),
  across the whole model: the game map's own values in its box; for about 1,000 miles around it the map's kind
  of low-level weather worked out on a coarser grid (the wide window, ready 24 world hours after it is first
  made); beyond that the large-scale model alone, where the composites read low. The legend says which.
- Mesoanalysis (`/analysis`) draws county lines and the larger cities under "Show". The live world's soundings
  (select a point on the map) are an admin's only: `/api/live/sounding` refuses anyone else (the owner, 2026-11-13).
- Soundings for everyone come from the models: select a point on the Models map (short range, the forecast hour on
  show) or inside the game map's box on the long range page; `js/pages/soundingPanel.js` shows it over the page.
- A day has no page, for anyone, until it has ended.
- Day summaries (`/days`): saved days are public; recent days, saving and removing are admin only.
- Chasers and the mesoanalysis page's world controls: as before.

## Replays and GIFs

A day's replay (`server/ReplayArchive.js`) is kept for 16 world days (two real days) after the day: the hourly
mesoanalysis and large-scale frames and every warning. The day page (`/day/<id>`) links to the two replay
pages and plays the warnings on a time slider, over the whole map's composite reflectivity (the radar page's 1 km
mosaic, kept every 10 minutes from 2026-11-15; a tick box turns it off) with the tornadoes on the ground marked:
selecting one opens its panel. Selecting a tornado's track on the "What happened" picture opens
its panel: a map zoomed to its path with the survey's swath and damage points as diamonds coloured by rating
(select one for what was damaged), its damage indicators (kept with the saved summary, for good), and its radar
loop: reflectivity, storm-relative velocity and correlation coefficient from before touchdown until after it lifted
(kept with the replay; scanned after the event when the radar threads are free, so a new tornado's loop can be
some minutes behind, and the panel says how many scans are still to come).

"Save loop as GIF" (`js/gif.js`) makes the animated picture in the browser from whatever the page is showing: on
the mesoanalysis and large-scale pages (live or replay) and the warnings replay. A GIF of the large-scale charts
is of the view on show.

## Looking at changes

`node scripts/site-preview.mjs` serves the pages from this checkout on port 8090 and passes every `/api/`
request to the hosted engine, so page work needs no local engine.
