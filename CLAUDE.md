# WWII Secret Missions (working title)

A historically based first-person game about real, often little-known secret
missions of WWII. The historicity is the hook. It is a passion project for a
small niche, not a commercial product. It is also a test of whether AI-assisted
development can produce a full game rather than a single-scene demo.

The repo began as a playground for reusable three.js code, and that playground
is now the game's test bench.

## Current goal: Vemork
The first mission is the February 1943 raid on the heavy water plant at Vemork,
Norway (Operation Gunnerside). Follow `docs/vemork-plan.md`, one step at a time, and
tick items off there as they are done. A step is finished when the user agrees it meets
its pass mark. Don't make final art for the map until the grey-box mission is fun to play.

The look is proven: every step of `docs/roadmap.md` has passed. It stays as the record of
how the art and effects were made.

Don't start other missions, or build systems only they would need, until Vemork is
fun to play.

## Design principles
- Stealth and infiltration first. The real team got in and out without firing a
  shot, so combat is a last resort, not the main activity.
- Gun handling is a priority. Combat is rare, so when it comes it must feel right and be a test of
  skill: real kick the player has to fight, and spraying is punished. This holds for every weapon.
- Let real places, plans and constraints drive the level design.
- Never present invented details as fact. Record sources in `docs/missions/`, and
  mark what is documented, what is disputed and what we made up.

## Art direction
Early 2000s, roughly 2000-2004, as people remember it rather than a strict copy.
References: *Medal of Honor: Allied Assault*, *Hidden & Dangerous 2*.
- Realistic proportions, simple geometry: about 1,500-3,000 triangles per character.
- Photo-based textures at 256-512 px, simple materials, a muted cold palette.
- Modern where it helps play: real-time light and shadow, long view distances, high
  resolution, smooth controls. The player must be able to read light from dark.
- Avoid flat-shaded toy-like low poly, PS1-style wobble, and glossy modern materials.

## Structure
- `src/game/`: the game itself: player, guards, missions, menus. So far the guard
  (`Guard.ts`), the rules of a raid (`Raid.ts`, `Alarm.ts`) and all below; the rest still lives in test scenes.
  `missions/` holds each mission's places, guards and buildings; `places/valley.ts` the valley at Vemork with its woods and river.
- `src/lib/`: reusable pieces that know nothing about this game. Must not import
  from `src/game/`, `src/playground/` or `src/scenes/`.
- `src/scenes/`: test scenes for building and tuning one thing at a time. Each file
  default-exports `defineScene({...})` and appears in the sidebar automatically.
- `src/playground/`: only the shell that hosts the test scenes. Keep it small.
- `docs/missions/`: sourced research for each mission.
- `docs/vemork-plan.md`: the steps for building the first mission.
- `docs/roadmap.md`: the finished art and effects steps, and how each was made.
- `tools/models/`: Blender scripts that build the models. See "Models" below.
- `docs/ideas.md`: ideas for later. Add to it, but don't build from it unless asked.

## Code rules
- Plain three.js and TypeScript. Ask before adding a runtime dependency.
- In `src/lib/`, pass in what the code needs (scene, camera, options). No globals
  or singletons.
- Anything that allocates GPU resources or adds listeners has a way to dispose them.

## Models
- Each model is a script, `tools/models/<name>.py`, run in Blender without its window.
  `npm run models` builds them all, `npm run models -- <name>` just one.
- It writes `public/assets/models/<name>.glb` for the game and `art/generated/<name>.blend`
  to open and look at. Both are overwritten by every build, so change the script instead.
- Shared helpers: `kit.py` (shapes, baking, export), `sculpt.py` (soft organic shapes),
  `gun.py` (weapons and tools), `plant_shape.py` (trees and bushes) and `prop.py` (props with photo surfaces).
- The soldier's animations are in `soldier-moves.py`, apart from his body, so they rebuild
  in seconds. Falls settle on the surface of the finished `soldier.glb`, so rebuild them after changing his body. Legs and upper body are separate, and `src/game/soldier/moves.ts` mixes them.
- The player's own arms (`arms.py`, helper `arm_shape.py`) are the same in every mission, and so
  are their movements (`arms-moves.py`). New clothes are new `sleeves-*` and `gloves-*` models on
  that skeleton, never new arms or animations. `src/game/arms/Arms.ts` puts them on.
- A new weapon for the player is a model, its moves in `arms-moves.py` and an entry of settings in
  `src/game/arms/weapons.ts`. Don't write code for one weapon; add a setting all can use.
- Work without a gun, such as cutting or lighting, is a move in `arms-moves.py` and an entry in
  `src/game/arms/tasks.ts`. `HandsOn.ts` moves the player's view to the work and back.
- Killing a guard from behind is `src/game/Takedown.ts`. The player's half is the task `silence`, the guard's is `caught` in
  `soldier-moves.py`; they must fit each other. Look at them in the "Knife takedown" scene.
- What bullets hit goes through `src/game/gunfire/Bullets.ts`, for every weapon and scene. Give it whatever is solid.
- Plants and rocks stand side by side in one file per kind. `src/lib/nature/Planting.ts` draws many of
  them, and adds the snow, so never model snow onto them.
- 1 unit = 1 m. Origin on the ground, in the middle. The front faces -Y in Blender, which
  is +z in three.js. File names in kebab-case.
- Moving parts are separate objects with their origin at the hinge.
- Look at the result in the "Model viewer" scene.

## Surfaces and props
- Photos in `art/textures/` become the game's textures through `tools/build-textures.py`, which also paints the sheet
  of stains. New ones go in its list, in `src/game/places/textures.ts` and in `CREDITS.md`.
- `Finishes` in that file makes materials with close-up grain and snow. Shapes from `block` have texture coordinates in
  metres. `src/lib/render/Decals.ts` puts stains and cracks on them.
- Props are painted with the same photos (`tools/models/prop.py`). `src/lib/models/Props.ts` places them, and
  `pipeRun` lays pipe from point to point.

## Picture and speed
- `src/lib/render/FinalPicture.ts` treats the finished picture; the game's look is in `src/game/look.ts`. Scenes for
  judging models set `neutral: true`.
- The readout in every scene shows what a frame costs. The game must run on low-end PCs. Aim for 60 per second at 1080p
  on the development PC's built-in graphics, about 13 ms on the graphics card; less is better, as many are weaker. Measure before making something faster; the slow part is often not the expected one.
- Never change how many lights are visible or cast shadows while playing: it rebuilds every material. Also don't hide an object that holds a light. Use `ShadowBudget`
  where there are more than about 8 lamps, and let every lamp in sight cast: shadows must never appear as the player
  walks up to something. Use `steadySun` for a sun or moon that follows the player.
- Plants take lamps by their corners and without shadows (`plantMaterial.ts`), and cast shadows only from the sun or moon:
  a lamp worked out for every dot of every twig was the slowest thing in the game.
- Pictures with transparency are WebP, others JPEG.

## Checking work
- Run `npm run typecheck` and `npm test`, and look at visual changes in the browser.

## Git
- "Commit and push" means straight to `master`. Don't make a branch unless the user asks for one.
