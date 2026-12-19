# Mass Effect 1 Checklist

A mobile-first, zero-dependency checklist for **Mass Effect 1** (*Legendary Edition* and *Original 2007*), designed to keep open on your phone while playing.

[Open the checklist](https://sigfriedjk.github.io/mass-effect-1-checklist/index.html)

## Features

- **Location Picker & Focused View**: Dropdown selector for **The Citadel**, **SSV Normandy**, story worlds, every **Mako landing planet**, and every **star system**. Immediately answers: *(1)* what to do & collect here, *(2)* what not to miss before leaving (including hub terminal pickups), and *(3)* whether you've collected every Mako surface item.
- **Per-Planet Mako Checklists**: Every landing world breaks down its surface collectibles individually (`Asari Writing`, `Light Metal #1`, `Light Metal #2`, etc.) with 2-way sync to the planet row, **Galaxy**, and **Collect** tabs.
- **Missions & Assignments**: Main story missions and side assignments sortable by **Period**, **Area / Planet**, or **Cutoff / Missable**, with live remaining counts before Virmire/Citadel Lockdown and Ilos. Includes inline search, *Hide done*, *Missable*, and *Squad tip* filters, plus `Acquired` toggles for off-world quests.
- **Galaxy & Uncharted Worlds**: All 17 clusters / 41 systems with Edition-specific route order numbers, surveyable resource chips, asteroid bearings, hazard warnings, inline Mako checklists, and wiki links.
- **Collections (Live Sync)**: Tracks all **21 Citadel Keepers** (20 needed in LE1, 21 in Original) and all 5 UNC collection quests directly from the planets, Mako surface items, and asteroids you check off.
- **Squad & Reference Guide (Toggleable)**: Filterable squadmate matchup guide adapted from Temporaryeditor78's Mass Effect Wiki post, plus Major Checkpoints, Charm/Intimidate Cheat Sheet, and LE1 vs. Original differences. You can hide squadmate recommendations in **Settings & Save** (switches the tab to **Guide**).
- **Simple Local Saving**: Autosaves to browser `localStorage` with session Undo and JSON Export / Import (no accounts, servers, or build step).
- **Edition & Background Options**: Switch between *Legendary Edition* (with optional *Pinnacle Station PC Mod* toggle) and *Original (2007)*, and filter Shepard's pre-service background assignment (*Colonist*, *Spacer*, *Earthborn*, or *All*).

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
