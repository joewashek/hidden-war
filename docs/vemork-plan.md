# Vemork plan

How we build the first mission. The history and its sources are in `docs/missions/vemork.md`.
One step at a time. A step is finished when the user agrees it meets its pass mark.

**The question to answer:** is the raid fun to play, from the gorge to the escape?

**The main risk** is making a beautiful plant before knowing that. So the whole mission is
played in plain blocks first, and final art waits until step 3 has passed.

## Scope
- The mission starts at the top of the gorge. The ski approach and the road are left out, as
  they need systems we don't have.
- It must be possible to finish without firing a shot or killing anyone, as the real team did.
- Reuse the guards, alarm, weapons and sabotage tasks that exist.

## Steps

### 1. Layout research
- [x] Look for period photos, maps, aerial photos and plans of the site.
- [x] Settle what we can: fence, gates, guardhouse, bridge, railway, both main buildings, cable
      tunnel, window, cell room, floodlights, mines, machine guns, river crossing and climb.
- [x] Draw a site plan in the scene's metres, with every item marked documented, disputed or
      made up.

**Pass:** nothing on the plan is unmarked, and you agree with what we made up.
**Status:** passed, 29 December 2026. See `docs/missions/vemork-plan-site.svg` and
`vemork-plan-yard.svg`, and "Site plan" in `docs/missions/vemork.md`.

### 2. The whole mission in grey boxes
Plain blocks on the real terrain, in one scene.
- [x] Gorge descent and river.
- [x] Climb to the railway.
- [x] Railway approach, fence and gate.
- [x] Plant: guards, a way in, the cell room.
- [x] Charges, fuse and escape.

**Pass:** it can be played from start to finish without help.
**Status:** built, 29 December 2026, and waiting for your verdict: the "Vemork mission (grey box)" scene. Left out so far: the
mines and machine gun do nothing, the lower gate stays locked, the bridge can't be crossed, and only 5 of about 15 men are there.
It takes 15-20 ms on the graphics card in a window smaller than 1080p, over the 13 ms we aim for, as the woods scene does too.

### 3. Play and fix
- [ ] Length of each stretch, the climb, sightlines, guard placement and how hard it is.
- [ ] Guards finding a body.

**Pass:** you want to play it again.

### 4. Final art, one stretch at a time
- [ ] The plant first, as it has the most new models. Then railway, climb and gorge.

**Pass:** each stretch looks as good as the proof scene, at 60 per second at 1080p on the
development PC.

### 5. Finish
- [ ] Sound, briefing, ending, and what is documented, disputed and made up.
- [ ] Speed on an older, weaker PC.
- [ ] Watch people play in silence (see "First release on itch.io" in `docs/ideas.md`).

**Pass:** ready for the itch.io page.
