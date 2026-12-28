# Art and effects roadmap

Before building the real Vemork mission, prove that three.js, and the way we make
assets, can deliver the game's look. Each step is one test scene with a pass mark.
The look itself is defined in `CLAUDE.md` under "Art direction".

**The question to answer:** can we make a soldier, a weapon, a place and an explosion
that would not look out of place in *Medal of Honor: Allied Assault* or *Hidden &
Dangerous 2*, at 60 frames per second in a browser?

three.js can draw all of this. The real risk is **making the assets**: believable faces,
hands and movement. So the riskiest steps come first.

## Where we are (27 December 2026)

| Area | Today | Verdict |
|---|---|---|
| Light, shadow, snow, mood | Night stealth test | Close to the target already |
| Building and textures | Built and painted in code | Good stand-ins, too clean and regular |
| Guard | Separate rigid parts built in code, 2,368 triangles | Reads as a wooden mannequin. Mitten hands, block feet, painted ball for a head |
| Guard movement | Legs and one arm swung by code | Walks and shifts his weight, nothing else |
| Weapons | A few tubes on the guard's back | Outline only. Nothing in the player's hands |
| Explosions, muzzle flash, smoke | None | Not started |

The guard already uses most of his 1,500-3,000 triangle budget. More triangles won't fix
him: he needs one continuous skinned body, a skeleton and a photo-based texture.

## The order

| # | Step | Risk | Needs |
|---|---|---|---|
| 1 | Asset pipeline | High | - |
| 2 | Soldier: body, face, hands, feet | High | 1 |
| 3 | Soldier: animation | High | 2 |
| 4 | Weapon models | Medium | 1 |
| 5 | First-person hands and weapons | High | 3, 4 |
| 6 | Effects kit and gunfire | Low | 4 for muzzle flash |
| 7 | Explosions and damage | Medium | 6 |
| 8 | Surfaces and props | Low | 1 |
| 9 | Landscape: rock, trees, water, sky | Medium | 8 |
| 10 | Final picture and speed | Medium | all |
| 11 | Proof scene | - | all |

Steps 6 and 8 don't depend on the soldier, so they are good to switch to when he is stuck.

---

### 1. Asset pipeline
Find out how we make models at all, using one simple prop such as a fuel can.
- [x] Choose the route (see "Decided" below).
- [x] Export to glTF (`.glb`), load it, and dispose of it cleanly.
- [x] Settle scale (1 unit = 1 m), facing, naming and folders.
- [x] A **model viewer** test scene: turntable, day / lamp / night light, wireframe,
      triangle count, texture size, animation picker. Every later step uses it.

**Pass:** change the source model, run one command, and see the change in the viewer.
**Status:** passed, 27 December 2026. The prop is a German 20-litre fuel can. Its
outline and the placing of its markings are a guess, to be checked against photos.

### 2. Soldier: body, face, hands, feet
One German sentry in a greatcoat, to replace the current guard.
- [x] **Body:** one skinned mesh with natural shoulders, elbows, knees and coat folds.
- [ ] **Face:** real nose, brow, jaw and ears in the mesh (done); the rest from a
      photo-based texture (painted in code for now).
- [x] **Variety:** adjustable face, skin tone, height and build, so guards aren't clones.
- [x] **Eyes:** blink, and turn towards what he is looking at.
- [ ] **Hands:** a thumb, a separate index finger and the other fingers grouped, with
      poses for relaxed, gripping and pointing. Gloved and bare.
- [x] **Feet:** shaped boots with heel, sole and a toe that bends.
- [ ] **Kit:** helmet, belt, pouches and rifle as separate pieces fixed to bones.
- [ ] A simpler version for far away.

**Research first:** which unit and uniform were at Vemork. The notes don't cover it.
**Pass:** at 2 m under the door lamp he looks like a person, and 3,000 triangles is enough.
**Status:** passed, 27 December 2026. About 2,580 triangles dressed. See the
"Soldier line-up" scene. Instead of three fixed faces, every man is adjustable: skin tone,
cheekbones, jaw, nose, brow, three heights and three builds (`src/game/soldier/`).
Still to do: a simpler version for far away. His skin and cloth are
painted in code, not from photos. The unit at Vemork is still unknown, so he is a standard
army sentry.
Second pass, passed by the user, 28 December 2026: a helmet with the German outline
(peak, step down in front of the ears, flared skirt, dark inside) in place of the round pot;
shading painted into the face; folds, grain and wear on the coat; black boots; a bayonet on
his belt (our guess); the rifle lies on his back instead of floating behind it. About 2,680
triangles.

### 3. Soldier: animation
- [x] Skeleton and skinning that hold up at shoulders, hips and under the coat.
- [x] Core set: idle, look around, walk, run, turn on the spot, rifle slung and in hand.
- [x] Stealth set: notices something, investigates, raises the alarm, searches.
- [x] Combat set: aim, fire, work the bolt, reload, hit, and three ways of falling.
- [x] Smooth blending; feet that neither slide nor sink on slopes.
- [x] Upper and lower body independent, so he can walk while looking or aiming.
- [x] Driven by the existing `Sentry` states, with footsteps still in time.
- [x] Simple faces: neutral, alarmed, shouting. No lip sync.

**Pass:** with the interface hidden, you can tell calm, suspicious and alert apart from
his body alone at 15 m.
**Status:** the walk and run are approved, 27 December 2026. Turning and the stealth set are
built. See "Soldier line-up" and "Night stealth test". The rifle moves are
approved: off his back, ready, running with it, aiming, firing and working the bolt.
So are the falls. Everything on the list is built; fitting him to slopes, reloading and
flinching wait for your verdict.
Second pass, passed by the user, 28 December 2026: standing, he shifts his weight
from leg to leg, looks about and hunches against the cold; walking, his hips sway, his feet
land nearer the middle and his arms hang looser; his shoulders slope; when suspicious or
searching a hand goes to the sling of his rifle; he sets his feet apart to aim.

### 4. Weapon models
Weapons fill the screen in first person, so they get more detail than other props: about
1,500-2,500 triangles in the player's hands, 300-600 on a guard.
- [x] **Rifle:** German bolt-action (Karabiner 98k), with a working bolt.
- [x] **Pistol:** Colt .45 (M1911A1). Built. A German one waits until a mission needs it.
- [x] **Submachine gun:** Thompson (M1928A1). Built. A German one waits until a mission needs it.
- [x] **Thrown:** Mills bomb. A German grenade waits until a mission needs it.
- [x] **Quiet tools:** metal cutters, Fairbairn-Sykes knife, chloroform pad.
- [x] **Demolition:** charge, fuse, and matches to light it.
- [x] Moving parts separate: bolt, slide, magazine, trigger.
- [x] Worn wood and blued steel, using simple shine and no glossy modern materials.

**Research:** see "What the raiders carried" in `docs/missions/vemork.md`. Thompson
submachine guns and Colt .45 pistols are named in sources; grenade and knife types are not.
No source names a German pistol, submachine gun or grenade at Vemork. The Kar98k is the usual German
rifle of the period, not yet confirmed for Vemork.
**Pass:** each is recognisable from its outline, and matches reference photos side by side.
**Status:** all models passed by eye, 27 December 2026. The Thompson, Colt and Kar98k were then
corrected from museum and collectors' photos and passed again. The small tools haven't
been compared with photos. The exact models and the look of the tools are our choice; each script
in `tools/models/` says what is sourced.

### 5. First-person hands and weapons
The thing the player looks at all game, and a style of its own in that era. How the guns handle is a
priority of the whole game, not only how they look.
- [x] Arms and sleeves: white snowsuit over British uniform, as documented. Built as one set of
      arms, skeleton and movements for all missions, with sleeves and gloves as separate models
      that follow it (`src/game/arms/`). The user passed the hands.
- [x] Drawn so the weapon never pokes through walls, but still takes the scene's light.
- [x] Raise, lower, idle sway, walking bob, aim, fire, reload, work the bolt. The Thompson has
      all of these and so does the Colt, both good enough for now according to the user. The rifle
      has them and passed. The shots of the Thompson and the rifle, and the sounds of
      the rifle's bolt and clip, are stand-ins made from the Colt's and an Uzi's recordings.
- [x] Kick and spread: the view climbs, long bursts lose control, and the hip and walking spread the
      shots. Settings per weapon in `src/game/arms/weapons.ts`. **Pass:** short aimed bursts hit at
      15 m, an empty magazine sprayed doesn't, and pulling the mouse down is a skill. The user passed it.
- [x] Non-weapon actions: force a door, cut a chain, place a charge, light a fuse. The user
      says they are good; sounds and polish come later. See "Sabotage tasks". Settings in `src/game/arms/tasks.ts`.

**Pass:** rifle reload and fuse lighting both look right with no cuts or floating hands.

### 6. Effects kit and gunfire
A small reusable particle system in `src/lib/effects/`, done the way games did it then:
flat pictures that always face the camera, animated frame by frame from a sheet.
- [x] Particle emitter: sprite sheets, size, colour and fade over life, gravity, wind (`Particles.ts`).
- [x] Smoke takes on the scene's light, or it will glow in the dark.
- [x] Muzzle flash with a brief light, ejected cases, tracers. Sizes per weapon are in `weapons.ts`.
- [x] Bullet hits for snow, concrete, wood and metal: puff, sparks or chips, and a mark. A new
      surface is an entry in `src/game/gunfire/surfaces.ts`.
- [x] Reuse for footstep snow, chimney smoke, steam (`Plume.ts`). Breath was there already (`Breath.ts`).
- [x] Fixed limits, so a firefight can't slow the game down.

**Status:** passed, 27 December 2026. See the "Gunfire" scene. Hits have no sound yet.

**Pass:** a rifle shot at night into each of the four surfaces reads clearly by eye.

### 7. Explosions and damage
Layered, as in that era: flash, fireball, sparks, flying debris, then slow smoke.
- [x] **Grenade in snow:** flash, dirt and snow thrown up, scorch mark.
- [x] **Charge indoors:** the Vemork one. Flash through a doorway, dust, smoke rolling out.
- [x] **Large blast:** fuel or ammunition, with a fireball, for later missions. A new kind is an entry in
      `src/game/blasts/blasts.ts`.
- [x] Brief light, camera shake, muffled hearing, sound arriving late from far away (`BlastFeel.ts`).
- [x] Damage by swapping an intact model for a broken one, with loose pieces: a window,
      a door and a heavy water cell (`src/lib/damage/Breakable.ts`, models with `tools/models/breakable.py`).
      No general destruction system.
- [x] Burning fuse with sparks and a readable 30 seconds (`BurningFuse.ts`).

**Status:** passed, 27 December 2026. See the "Explosions" scene. Blasts don't hurt anyone yet.

**Pass:** all three look different in kind, not just in size, and none drops a frame.

### 8. Surfaces and props
- [x] Photo-based textures at 256-512 px for snow, rock, concrete, brick, wood, rusty and
      painted metal, ice. Record every source and licence in `CREDITS.md`.
- [x] A second detail texture up close, and blending between snow and rock.
- [x] Decals for dirt, stains, cracks and period signs.
- [x] Prop set: crates, drums, fence, gate, lamp, pipes, valves, railway track, desk.
- [x] One interior test room with machinery, lit by bare bulbs.

**Pass:** the night stealth corner, redone with these, clearly beats today's version.

**Status:** passed, 27 December 2026. See "Surfaces and props", "Machine room" and "Night stealth test",
where "look" switches to the version before.

### 9. Landscape: rock, trees, water, sky
Tried on a 200 m patch of the real terrain, not the whole valley.
- [x] Cliff meshes over the height map, which can't do overhangs. Built: rock faces are made around the
      player wherever the ground is steep (`src/lib/terrain/CliffFaces.ts`), and the ground shows snow
      or rock by steepness (`rockySnow.ts`). See "Vemork woods". The user passed them. The
      rock picture is painted by code; a photo would look better close up.
- [x] Snowy pines and birches: full models near, flat pictures far away. Built, with spruces, bushes,
      dead wood, boulders and icicles as well (`src/lib/nature/`). One model
      serves every season, since the snow is a setting. See "Trees, bushes and rocks" and "Vemork
      woods". The user says the nature looks really good.
- [x] Plants and rocks get in the way by height: small ones let the player through, bushes and small
      trees slow them down, and tall trees (trunk only), dense junipers and rocks stop them. The
      heights per kind are in `src/game/nature/plantRules.ts`. The user passed them.
- [x] Partly frozen river with water running over the ice, as documented. Built: `src/lib/terrain/River.ts`
      follows any line of points, in a channel cut by `HeightField.withChannel`. The ice can be walked on, and open water slows the player down.
      Steep stretches are rougher and sound like rapids, calm ones trickle (`src/lib/audio/LineSound.ts`). The user
      passed the look and the sounds.
- [x] Overcast night sky, fog, and falling and blowing snow. Built: `CloudySky`, `Snowfall`, `BlowingSnow` and
      `Wind` in `src/lib/effects/`. One wind drives the clouds, the snow and its own sound. See "Vemork woods".
      The user passed them.
- [x] Distant mountains beyond the 4 x 4 km of our terrain. Built: the real mountains of 40 x 40 km
      (`src/lib/terrain/Mountains.ts`). See "View: the mountains". The user passed them.
- [x] Footprints in snow. Look only; guards following them would be a new mechanic. Built:
      `src/lib/effects/SnowPrints.ts`, with boots and the trough left by crawling. New snow fills them.
      Steps can be heard too, on snow and in the wet (`src/game/player/steps.ts`).
      The user passed both.

**Pass:** a view across the gorge has depth, and you can read a route through it. **Passed.**

### 10. Final picture and speed
- [x] Colour grading towards the muted cold palette. Try light bloom and film grain, and
      keep them only if they help.
- [x] Shadows that are stable, with a limit on how many lights cast them.
- [x] Compressed models and textures, and a loading screen.
- [x] A frame-time and draw-call readout in the test bench. Start watching it in step 2.

**Pass:** 60 frames per second at 1080p in the proof scene. On low-end PCs, to reach as many players as possible.

**Status:** passed, 27 December 2026, and measured again in the proof scene. See "Final picture", and "Picture and speed" in every scene. Measured on
the development PC, which has built-in Intel graphics: 60 at 1080p. The heaviest views of the woods reach that by
lowering the sharpness to about 75%. Not yet tried on an older, weaker computer (see `docs/ideas.md`).

### 11. Proof scene
One small, invented place, about 60 seconds long, using everything above: approach through
snowy trees, pass two animated guards, enter a room, place a charge, light the fuse, get
clear, and watch it go. Plus a separate firing range for the weapons.

**Pass:** you watch a recording and say "yes, that's the game". Then Vemork starts.

**Status:** passed, 27 December 2026. Vemork can start. See "Proof scene" ("PLAY: the whole raid") and "Firing range".
The proof scene runs at 60 per second at 1080p on the development PC, at 75-80% sharpness.
Steps on concrete, metal and wood are in `src/game/player/steps.ts`; only concrete is used so far.
Bullets are heard where they hit (`src/game/gunfire/HitSounds.ts`), and so is the sabotage work (`tasks.ts`).
Now and then one whines away from metal or concrete.
Guards who are certain of the player stop and shoot back (`src/game/gunfire/Marksman.ts` for their aim, `ReturnFire.ts`
for the rest). The third wound ends the raid. A shot or the siren makes every guard who hears it take his rifle
in his hands, so he fires sooner; footsteps don't. In "Firing range", tick "The men shoot back".

Added 28 December 2026: with the knife in hand (3), E kills an unaware guard from close behind (`src/game/Takedown.ts`). See
"Knife takedown". It waits for the user's verdict. Nobody finds the body yet.

---

## Decided: how we make models
Blender, driven by scripts, without an MCP server for now (27 December 2026). The other
routes are kept here in case a step fails its pass mark.

| Route | For | Against |
|---|---|---|
| **Blender, driven by scripts** (chosen) | Free. Claude can write and run the scripts, and you can open the result and adjust it by hand. Does skeletons and skinning properly | Blender must be installed. Faces and natural movement are hard to script |
| Code only, as now | Nothing to install | Where the mannequin came from. Poor for faces and skinning |
| Ready-made models and animations | Quickest good faces and movement | Licences to check, mixed styles, rarely accurate uniforms |
| AI model generators | Fast first drafts | Messy meshes that need rebuilding; licence and cost vary |

**Suggestion:** Blender scripts for weapons, props, uniforms and kit. For the bare head,
hands and motion, allow a licensed ready-made base that we adapt. Test this in step 1, and
again after the first head in step 2: if it isn't good enough, change route before going on.

## Rules for this roadmap
- One step at a time, each in its own scene in `src/scenes/`. Reusable code goes to `src/lib/`.
- Compare against screenshots of the reference games, side by side, not from memory.
  Don't copy their assets.
- A step that fails its pass mark twice gets a rethink of the method, not a third polish.
- Real weapons and uniforms follow the same sourcing rule as `docs/missions/`.
- **Not included:** other missions, vehicles, new guard behaviour, multiplayer, the real
  Vemork layout. New ideas go in `docs/ideas.md`.
