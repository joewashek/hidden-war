# Space station game: starting spec

Working title: none yet. Written 31 December 2026 to start a new repo.

This file is for whoever builds the game, person or AI, and assumes no other background. Items marked
**[decided]** were agreed with the owner. Items marked **[proposed]** are defaults to build with until the owner
says otherwise. Numbers are starting points for tuning, not requirements.

## 1. The game

You are a retired space soldier. You inherit a run-down space station orbiting a small, ancient, abandoned
planet. It was once a busy stop for travellers, like a gas station today, until a war on the planet emptied it.
You gather things on the planet, sell them to passing ships, and use the money to bring the station back to life. **[decided]**

- Hybrid of sim, survival and tycoon, in first person 3D. **[decided]**
- Free, played in a browser, supported by optional donations. No Steam release. **[decided]**
- The station has one deck. **[decided]**
- The planet will have several biomes, and eventually combat in them. Neither is in the prototype, which has one landing
  site and no combat. **[decided]**
- The aim is to make a game and see whether people like it, not to compete with commercial games. **[decided]**

### The core loop
1. A ship docks and wants something.
2. You go down to the planet and get it.
3. You bring it back and serve the ship.
4. You buy an upgrade that changes your next trip or your next customer.

**The link between the halves is the point of the game:** what customers want decides why you go down, and what
you bring back decides what the station can become. Test every new feature against this.

### Design principles **[proposed]**
- **Tycoon is the core.** Survival is light pressure on planet trips (oxygen, how much you can carry). No hunger,
  thirst or sleep meters.
- **By hand first, automated later.** The player does a job themselves before they can buy something that does it.
- **Familiar jobs, strange place.** Ships need fuel, water, food, repairs and rest. Don't sell invented substances
  that need explaining.
- **Upgrades change what you do,** not only a percentage.
- **Mistakes cost time, never the save.** It must be impossible to get stuck with no way to earn.
- **Short sessions.** One full loop takes about 10-15 minutes, and leaving at any moment loses very little.
- **Few words.** The first ship docks within about a minute of starting, and the player learns by serving it.

### Open questions for the owner
Work can begin without these. Ask before building anything that depends on one.

| Question | Default until answered |
|---|---|
| Mostly running the station, or mostly exploring? | Mostly the station, with trips to keep it stocked |
| Mood: lonely and eerie, cozy, or funny? | Quiet and lonely at first, warmer as the station revives |
| Who or what do you fight on the planet, and why? | Undecided. Build nothing for it yet |
| Which biomes are there? | Undecided. The prototype's site is plain rock and wreckage |
| How much of a story is the war? | Hinted at through places and salvage; no cutscenes or quests |
| Art direction? | Worn, practical, used-looking machinery. Settle it after the grey-box test |
| What fell flat in the earlier WWII prototype, besides its short missions? | Unknown. Worth asking early |

## 2. The prototype

**Question to answer:** is the loop fun for 20-30 minutes, in plain grey boxes?

Don't make final art, a second landing site or extra systems until the owner has played it and says yes.

### In
- **Station:** one deck with one main room, one docking bay with a window on space, a storage area, a shop
  terminal and a shuttle hatch.
- **Planet:** one landing site, roughly 150 x 150 m, with the three resources placed so that there is a choice of
  where to go.
- **Travel:** use the hatch, fade out, arrive. No flying.
- **Ships:** one docks at a time. It states what it wants and what it pays, and waits until served or turned away.
- **Trips:** oxygen runs down outside and refills at the shuttle. Carrying space is limited.
- **Saving:** automatic, plus export to and import from a file.

### Resources

| Resource | Customers use it for | How you get it | What makes it different |
|---|---|---|---|
| Ice | Water | Drill it out | Close and plentiful, but heavy |
| Fuel ore | Fuel | Drill it out | Far from the shuttle, so it costs oxygen |
| Scrap | Repairs | Search war wreckage | Light, but amounts vary |

Customers take these as they are. Refining comes later, if the loop is fun without it.

### Starting numbers

| Setting | Value |
|---|---|
| Oxygen | 240 s |
| Carrying limit | 20 kg |
| Weight of one ice / fuel ore / scrap | 4 / 3 / 1 kg |
| Price of one ice / fuel ore / scrap | 10 / 18 / 7 credits |
| Typical order | 3-6 of one resource |
| Time until the next ship, after one leaves | 20-40 s |
| Starting credits | 0 |

### Upgrades

| Upgrade | Cost | What it changes |
|---|---|---|
| Bigger oxygen tank | 120 | The far fuel ore can be reached without hurrying |
| Cargo sled | 200 | Much more per trip, but it slows you down |
| Second docking bay | 350 | Two ships at once, so one trip can serve both |
| Auto-drill | 500 | Left on a deposit, it gathers while you serve customers |

### Rules that prevent getting stuck
- Trips are free, and resources come back over time.
- Running out of oxygen brings you back to the station without what you were carrying. It costs nothing else.
- Turning a ship away is free, and another always comes.

### Out, on purpose
Combat and enemies (planned for later), more biomes (also later), flying, walking around a round planet, free-form base building, staff, several decks, story,
multiplayer, leaderboards, accounts, and progress while the game is closed.

## 3. Technical plan

### Stack
- Plain three.js and TypeScript, Vite, Vitest. `lil-gui` for tuning panels in test scenes only.
- The old repo uses three `^0.188.0`, vite `^8.4.6`, vitest `^5.1.2` and typescript `^7.1.2`. Start from the same
  versions, so copied code works unchanged.
- Ask the owner before adding any other runtime dependency.
- No server. Everything runs in the page.

### Structure
```
src/
  lib/          reusable pieces that know nothing about this game
  sim/          the rules: economy, orders, inventory, oxygen, upgrades, time
  game/         what the player sees and does: station, planet, player, ships, screens
  scenes/       test scenes, one thing at a time
  playground/   the small shell that hosts the test scenes
tools/models/   Blender scripts that build the models
docs/           this spec, the plan, ideas for later
```
- `lib` imports nothing from the other folders. `sim` imports neither three.js nor `game`.
- The game and the test scenes are separate pages, so players never download the test scenes.

### The simulation
This is the heart of the game and has no equivalent in the old repo.
- One plain state object that can be written as JSON: no classes, functions or three.js objects in it.
- Everything that changes it goes through functions in `sim`. The 3D world and the screens read the state and ask for
  changes; they never edit it themselves.
- It advances in fixed steps and takes its random numbers from a seed kept in the state, so tests can repeat a run.
- Resources, upgrades and ship types are entries in data files. Adding one should rarely need new code.
- Cover it well with tests, including a simulated player who runs the loop for hours and never gets stuck.

### Saving
- Save in the browser after every sale, purchase and trip, and when the page is hidden.
- Every save carries a version number, and old versions are converted when loaded. Keep an example save of each
  version as a test.
- A damaged save must not stop the game from starting. Keep the previous good save as a fallback.
- Browsers may delete stored data, and may restrict it for a game embedded in another site. Say so to the player if
  saving fails, and offer the export.

### Running in a browser
- **Download:** aim for under 10 MB before the player can move, with the planet loaded after that.
- **Speed:** 60 frames per second at 1080p on the owner's built-in graphics, about 13 ms on the graphics card. Less is
  better, as many PCs are weaker. Measure from the first scene on.
- **One place at a time:** only the station or the landing site is drawn. The simulation continues for both.
- **Relative addresses:** set Vite's `base` to `'./'` and build asset addresses from `import.meta.env.BASE_URL`, so
  the game also works from a subfolder, as on itch.io. Copied code uses `assets/...`, relative to the page: this breaks if
  a page is in a folder of its own.
- **Mouse capture:** screens such as the shop must release the mouse, and take it back on a click when closed.
- **Hidden tab:** the game pauses. Don't catch up on lost time in one leap.
- Keyboard and mouse on a computer only. Say so politely on phones.

### Donations
A small link in the menu and on the credits screen. Never tied to play, and never a pop-up.

## 4. Reusing the old repo

Source: `C:\Users\jwashek\source\gdev\threejs-game-playground`, as of commit `552694f`. Treat it as read-only.

**Copy a piece when a step needs it, not before.** Bring its tests and whatever it imports. Once copied it belongs to
the new repo, and the two are not kept in step.

### Copy mostly as is

| What | Where | Notes |
|---|---|---|
| Walking and mouse look | `src/lib/player/` | Gravity and speeds are settings |
| Collisions with walls | `src/lib/player/boxObstacles.ts` | |
| Sound | `src/lib/audio/` | Skip `Siren.ts` unless there is an alarm |
| Finished picture | `src/lib/render/FinalPicture.ts` | Write new colour settings; don't copy `src/game/look.ts` |
| Shadows and frame cost | `src/lib/render/ShadowBudget.ts`, `steadySun.ts`, `FrameMeter.ts`, `SteadySpeed.ts` | |
| Props and pipes | `src/lib/models/` | `Props.ts` also needs `src/lib/render/surface.ts` |
| Particles and decals | `src/lib/effects/Particles.ts`, `Plume.ts`, `src/lib/render/Decals.ts` | |
| Ground | `src/lib/terrain/HeightField.ts`, `ChunkedTerrain.ts` | |
| Cleaning up | `src/lib/disposeObject.ts` | |
| Test scene shell | `src/playground/`, `src/main.ts` | |
| Model building | `tools/build-models.mjs`, `tools/models/kit.py`, `prop.py`, `breakable.py` | Needs Blender; `prop.py` imports `breakable.py`. Trim the `helpers` list to the files copied |

### Copy and change

| What | Where | Change |
|---|---|---|
| The player's arms | `src/game/arms/`, `tools/models/arms*.py`, `arm_shape.py` | Spacesuit sleeves and gloves. `Arms.ts` and `tasks.ts` import from `weapons.ts`: keep that link, with no weapons listed yet, as combat comes later |
| Work with the hands | `src/game/arms/HandsOn.ts`, `tasks.ts` | New tasks: drill, search, repair, connect a hose |
| Finding a way around | `src/lib/navigation/NavGrid.ts` | For visitors walking about. Built for fixed obstacles, so make a new one when the station changes |
| People | `src/game/soldier/` | Later, if visitors leave their ships. Its moves are chosen from the guards' states |
| Surfaces | `src/game/places/textures.ts`, `tools/build-textures.py` | Keep the metal and concrete; drop snow, brick and wood |

### Later, not for the prototype

| For | Where | Notes |
|---|---|---|
| Guns | `src/game/arms/` (`weapons.ts`, `Handling.ts`, `Recoil.ts`), `src/game/gunfire/`, `tools/models/gun.py` | Kick, spread, reloading and what bullets hit all work. The guns need new models |
| Enemies | `src/game/Guard.ts`, `src/lib/stealth/`, `src/game/soldier/` | Seeing, hearing, searching and shooting back. Written for human guards, so creatures need new bodies and moves |
| Being hurt | `src/game/player/Health.ts`, `Falls.ts`, `src/lib/ui/HurtFlash.ts` | |
| Explosions | `src/game/blasts/` | |
| Enemy camps | `src/game/Alarm.ts`, `Takedown.ts`, `Infiltration.ts`, `Raid.ts` | Raising the alarm, killing from behind, sneaking in. `Raid.ts` holds one mission's rules, so use it as an example |
| Biomes | `src/lib/nature/`, `src/lib/terrain/` (cliffs, river, mountains), snow in `src/lib/effects/` | Woods were the slowest scenes in the old repo, so measure early |

### Leave behind
Only what is tied to the setting: the Vemork site and its elevation data, and the WWII uniforms, weapon models and props.
Anything else may be useful one day, so look in the old repo before writing something new.

### Limits of the copied code
- **The ground has one height at each point.** There can't be one walkable floor above another, so the station has
  one deck. Several decks would need a different way of moving.
- **The ground is flat, not a globe,** hence separate landing sites.
- **Obstacles are upright boxes and circles.** Plan rooms on a square grid.

### Lessons that carry over
- Never change how many lights are visible or cast shadows while playing, or hide an object that holds a light: it
  rebuilds every material and the game stutters. Turn lights to zero instead. This matters for a station whose
  power comes back room by room, and for switching between station and planet.
- Anything that takes up graphics memory or adds listeners needs a way to dispose of it. Here the player changes
  place all the time, so test that going back and forth doesn't use more and more memory.
- Prove the game in grey boxes before making art.

### Licences
- Copy the matching entry of the old `CREDITS.md` with every asset.
- Most assets are CC0. Some sounds are CC BY and must be credited where players can see it, including the
  metal footsteps (`step-metal-*.ogg`), which suit a station. A credits screen is therefore needed.
- Don't use anything with a non-commercial licence, as donations may count as commercial use.
- Prefer CC0 for everything new.

## 5. Steps

One step at a time. A step is finished when the owner agrees that it passes.

### 1. Set up
- [ ] New repo with the stack, folders, `CLAUDE.md` (section 6) and this spec.
- [ ] Test scene shell, and an empty game page.
- [ ] Commands: `dev`, `build`, `typecheck`, `test`, `models`.

**Pass:** everything runs, and the built game works from a subfolder.

### 2. The rules, without 3D
- [ ] Resources, orders, carrying, oxygen, upgrades, time and saving, with tests.
- [ ] A plain test page with buttons that plays the whole loop.

**Pass:** a full loop can be clicked through, and the prices make each upgrade feel worth saving for.

### 3. The station in grey boxes
- [ ] Walk around the room, see a ship dock, read its order, use the shop.

**Pass:** it is clear what the ship wants and where to go, without help.

### 4. The landing site in grey boxes
- [ ] Travel, drilling, searching, oxygen, carrying, and coming back.

**Pass:** choosing what to fetch, and when to turn back, is interesting.

### 5. The whole loop
- [ ] Everything joined, all four upgrades working, saving and export.
- [ ] Simple sounds for drilling, docking and being paid. They matter to how it feels, even in grey boxes.

**Pass:** the owner plays for 20-30 minutes and wants to go on. **If not, change the loop before adding anything.**

### 6. After that, if it passes
Before combat is built, settle what it adds to the loop: for example, a richer deposit that is guarded, or ships that pay
for what enemies leave behind. It should give another reason to go down, and not become a second game beside the first.
Losing a fight should cost what you carry, as running out of oxygen does.

Decide the order then: art direction and one finished room, refining, more ships and resources, a second site,
restoring parts of the station, more biomes, combat in them, the story of the war, and a first public version. The best sign that people like it is
that they come back for a second session.

## 6. CLAUDE.md for the new repo

Copy this as a start and keep it short.

```markdown
# Space station game (working title)

A free browser game. A retired space soldier inherits a run-down station, gathers resources on the abandoned planet
below, sells them to passing ships and rebuilds. The full spec is `docs/spec.md`.

## Current goal
A grey-box prototype that answers: is the loop fun for 20-30 minutes? Follow the steps in `docs/spec.md` one at a
time and tick them off. A step is finished when the user agrees it passes. No final art or extra systems before then.
Combat and more biomes are planned for after the prototype: don't build them, or systems only they need, yet.

## Design principles
- What customers want decides why the player goes down. Test every feature against this.
- By hand first, automated later. Upgrades change what the player does.
- Mistakes cost time, never the save. The player can never get stuck.
- Don't settle the spec's open questions alone; ask.

## Structure
- `src/lib/`: reusable, knows nothing about this game, imports from no other folder.
- `src/sim/`: the rules. No three.js, and state that can be written as JSON.
- `src/game/`: what the player sees and does. Changes state only through `src/sim/`.
- `src/scenes/`, `src/playground/`: test scenes and their shell.
- `docs/ideas.md`: ideas for later. Add to it, but don't build from it unless asked.

## Code rules
- Plain three.js and TypeScript. Ask before adding a runtime dependency.
- In `src/lib/`, pass in what the code needs. No globals or singletons.
- Anything that allocates GPU resources or adds listeners has a way to dispose them.
- Resources, upgrades and ships are data. Don't write code for just one of them.
- A change to the saved state needs a new save version and a conversion from the old one.
- Never change how many lights are visible or cast shadows while playing.
- 1 unit = 1 m.

## Old repo
`C:\Users\jwashek\source\gdev\threejs-game-playground` is read-only. Copy from it when a step needs it, with tests and
the entry in `CREDITS.md`. What to take is in `docs/spec.md`.

## Checking work
Run `npm run typecheck` and `npm test`, and look at visual changes in the browser.
```
