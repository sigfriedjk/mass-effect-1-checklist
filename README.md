# Mass Effect 1 Checklist

A mobile-first, zero-dependency checklist for **Mass Effect 1** (*Legendary Edition* and *Original 2007*), designed to keep open on your phone while playing.

[Open the checklist](https://sigfriedjk.github.io/mass-effect-1-checklist/index.html)

## Features

- **Dedicated `Here` Tab (Location Focus)**: Two stacked dropdowns — choose **The Citadel** (with Citadel districts in the second select), **Mission Planets**, **Mako Planets**, **Star Systems**, or **SSV Normandy** — plus inline global search and a *Next on route* button. Immediately answers what to do/collect here and what locks when you leave without repeating cluttered status subtitles.
- **Per-Planet Mako Checklists**: Every landing world breaks down its surface collectibles **and** its mission site (`Mission site · ...`) individually, with 2-way sync to the planet row, **Galaxy**, and **Collect** tabs.
- **Missions & Assignments**: Always-browsable main story missions and side assignments sortable by **Period**, **Area / Planet**, or **Cutoff / Missable**, with word-AND search (including Citadel Keepers), *Active*, *Missable*, and *Squad tips* filters, `Picked up?` toggles, and mutually exclusive counting for *Besieged Base* / *The Negotiation*.
- **Galaxy & Uncharted Worlds**: All 17 clusters / 41 systems in Edition-specific route order with surveyable resource info, asteroid bearings, hazard warnings, inline surface checklists, and wiki links.
- **Collections (Live Sync & Yield-Scoped)**: Tracks all **21 Citadel Keepers** (20 needed in LE1, 21 in Original) and all 5 UNC collection quests sorted by route order. Ticking a collectible only marks that item on Mako planets.
- **Squad & Reference Guide (Toggleable)**: Filterable squadmate matchup guide adapted from Temporaryeditor78's Mass Effect Wiki post, plus Major Checkpoints, Charm/Intimidate Cheat Sheet, and LE1 vs. Original differences. Hide squadmate recommendations inline on the tab or in **Settings & Save** (renames the tab to **Guide**).
- **Phone-Ready Saving & Global Hide-Done Toggle**: Clean `ME1/LE1 Checklist` header with an eye icon toggle that hides completed items across every tab, plus `localStorage` autosave (`me1-checklist-v1`), separate UI prefs (`me1-checklist-ui`), Snackbar Undo for bulk/destructive actions, optional **Keep screen on** Wake Lock, JSON Export / Import, and `manifest.json` standalone launch.
- **Edition & Background Options**: Switch between *Legendary Edition* (with optional *Pinnacle Station PC Mod* toggle) and *Original (2007)* in **Settings & Save**, and filter Shepard's pre-service background assignment (*Colonist*, *Spacer*, *Earthborn*, or *All*).

## Files

- `index.html`, `styles.css`, `app.js` — mobile-first 5-tab UI (`Here | Missions | Galaxy | Collect | Squad/Guide`)
- `data.js` — static game data (`ME1Data`)
- `state.js` — pure state, validation, migration, progress math & JSON helpers (`ME1State`)
- `manifest.json`, `icon.svg` — standalone home-screen web app metadata
- `preview.js` — tiny local static server for testing
- `tests/data.test.js`, `tests/state.test.js` — Node assertions

## Local Preview & Tests

No dependencies or build step are required. With Node installed:

```sh
node preview.js
```

Then open [http://127.0.0.1:4173/index.html](http://127.0.0.1:4173/index.html).

Run automated data and state checks:

```sh
node --check data.js state.js app.js preview.js
node tests/data.test.js
node tests/state.test.js
```

## Sources & Credits

- System route order, assignments, planets, asteroid bearings, and collection data adapted from the [Mass Effect LE1 Systems Checklist Google Sheet](https://docs.google.com/spreadsheets/d/1RrZ7PJwIk7phBLX2dbHU84jpAiwXIjHXpFYnU-T_HV0/edit?gid=1917609324#gid=1917609324) (with minor completeness fixes such as adding Zaherux, naming Herschel's asteroid, fixing Ontarom's link, and adding `Noveria: Lorik Qui'in`).
- Squadmate dialogue matchup tips adapted from Temporaryeditor78's [Squadmate-mission matchups for maximum dialogue immersion](https://masseffect.fandom.com/wiki/User_blog:Temporaryeditor78/squadmate-mission_matchups_for_maximum_dialogue_immersion) on the Mass Effect Wiki.
- Additional verification of Legendary Edition differences (Keepers 20/21, Rogue VI level 10/20, Ally achievements, Pinnacle Station) from the Mass Effect Wiki and community guides.

An unofficial fan companion. Mass Effect is owned by BioWare / Electronic Arts.
