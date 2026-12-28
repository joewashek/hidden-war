# Ideas for later

Mechanics and features we might add, but **not yet**. Nothing here is agreed work:
don't build any of it until it is picked. The current goal is in `CLAUDE.md`.

"History" says what the idea rests on. The sources are in `docs/missions/vemork.md`.

## Tabled
Discussed and put off on purpose.

### Wind gusts that cover your footsteps
The wind rises and falls in gusts you can hear, and a strong gust shortens the
distance at which guards hear you. You wait for one, then move.
- **History:** strong, gusting wind that night, and steady machinery noise from the
  factory that covered the team's sound. Using single gusts as cover is our invention.
- **Today:** the wind is only something the player hears. Guards hear equally well
  whatever the wind does.
- **To settle:** the gusts must be heard, and perhaps seen in the snow, before they
  count, or it will feel random. The recording has gusts of its own, which would have
  to match the ones that count.

## Requested
Asked for by the user, for later.

### Gun handling
These hold for every weapon, with settings in `src/game/arms/weapons.ts` where they differ.
- **Slower while aiming.** Holding right mouse limits the player to crouching speed.
  - **Today:** aiming doesn't slow the player at all. Crouching speed is 1.8 m/s, walking 4.
- **Hip-fire reticle.** A large square of which only the corners are drawn, as is usual in
  shooters. Shown when firing from the hip, not when aiming.
  - **Today:** there is no reticle.
  - **To settle:** whether it grows and shrinks with the real spread of the shots, which the
    game already works out.
- **Zoom while aiming.** The view zooms in a little, by an amount set for each weapon.
  - **Today:** the view stays the same.
  - **To settle:** the mouse should probably turn the view more slowly by the same amount.

### Runs on weak computers
The user wants the game to run on low-end PCs, to reach as many players as possible.
- **Today:** 60 frames per second at 1080p on the development PC (built-in Intel graphics of a recent kind), by lowering
  the sharpness to 70% at the least. Older built-in graphics are weaker, and nothing has been tried on them yet.
- **To settle:** which older computer to test on, and what to lower next: fewer trees, shorter view, smaller shadows.

### First release on itch.io
Once Vemork is fun to play, put it on itch.io, free and in the browser, to see how people react. Call it the first
mission, not a demo.
- **Before the page goes up:** watch 5-10 people play it in silence. Decide what counts as a good reaction: finishing
  the mission, asking for the next one, or sharing it unprompted, rather than kind comments.
- **In the game:** count anonymously how many start, reach the plant and finish. At the end, ask "Which mission should
  be next?", with a way to leave an email address.
- **On the page:** what is documented, what is disputed and what we made up; how AI was used; and that plays are counted.
- **Finding players:** WWII history forums, *Hidden & Dangerous* fans, stealth game communities and three.js developers.
  Keep track of which group responds, as developers may praise the technology whether or not the game is fun.
- **If it goes well:** a Steam page, linked from the browser version, and a paid pack of about 3-5 missions. Adverts on
  game portals were discussed and seem a poor fit: they break the mood, and need far more plays than a niche game gets.
- **To settle:** itch.io's current limits on the size and number of files, and its rules on counting plays. Also whether
  mouse capture, fullscreen and sound work inside its page. A private upload of a test scene would answer the last.

## Suggested
Came up along the way, not yet discussed properly.

### Mechanics
- **Steadier when low.** Crouching or lying down lessens kick and spread, which rewards taking a
  good position.
- **Loud water as cover.** The rapids hide your steps, so a steep stretch of the river is a safer
  place to cross. How loud the river was in 1943 isn't known.
- **Machinery hum as cover.** Steady noise near the factory that hides your sound
  there. History: documented. Goes well with the gusts.
- **The midnight guard change as a clock.** Wait for the relieved men to settle before
  moving in. History: the team waited 30 minutes after the change.
- **Two ways in.** If the door won't do, find the cable tunnel or break a window, which
  is quicker but noisy. History: both were used.
- **The fuse as the way out.** Once it is lit, you have about 30 seconds to get clear.
  History: about 30 seconds from lighting to explosion.

### Sound
- **Engine sound for vehicles.** `sfx100v2_loop_machine_04.ogg` sounds like an old truck or other petrol engine. Ready
  for when there are vehicles or such equipment. It jumps where it repeats, so loop it with a `blend`.
- **Softer and heavier step recordings** for crouching, running and landing, in place
  of the same steps altered in code.
- **Recorded siren and metal door.** The siren is generated in code, and the door has
  no sound yet.
- Woods and guards: guards walk around tree trunks, trunks stop bullets and block their view, and pushing
  through a bush makes noise or hides the player.

