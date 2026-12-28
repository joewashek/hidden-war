"""Makes the sounds of bullets hitting and of the sabotage work, by laying recordings from art/sounds/layers/ over each other.

Run from the project folder: blender -b --python tools/build-layered-sounds.py
For the work it also prints the volume and length each sound needs in src/game/arms/tasks.ts.
"""
import aud
import numpy as np

LAYERS = 'art/sounds/layers/'
OUT = 'public/assets/sounds/sfx/'
RATE = 48000
BLOCK = 240  # samples: 5 ms
rng = np.random.default_rng(7)


def loudness(x):
    count = len(x) // BLOCK
    return np.sqrt((x[:count * BLOCK].reshape(count, BLOCK) ** 2).mean(axis=1) + 1e-12)


def layer(file, pitch=1.0, seconds=None, gain=1.0, folder=LAYERS):
    """A recording from the moment it is first heard. All are equally loud at their loudest before `gain`."""
    sound = aud.Sound(folder + file)
    x = sound.data().mean(axis=1).astype(float)
    x = np.interp(np.arange(0, len(x) - 1, sound.specs[0] * pitch / RATE), np.arange(len(x)), x)
    level = loudness(x)
    x = x[max(np.nonzero(level > level.max() * 0.1)[0][0] * BLOCK - BLOCK // 2, 0):]
    if seconds:
        x = x[:int(seconds * RATE)]
    level = loudness(x)
    x = x[:np.nonzero(level > level.max() * 0.006)[0][-1] * BLOCK + 2 * BLOCK].copy()
    fade = min(int(0.03 * RATE), len(x))
    x[-fade:] *= np.linspace(1, 0, fade)
    return x * gain * 0.2 / loudness(x).max()


def together(*parts):
    """Each part is a sound, or (seconds until it starts, sound)."""
    parts = [part if isinstance(part, tuple) else (0, part) for part in parts]
    mixed = np.zeros(max(int(at * RATE) + len(x) for at, x in parts))
    for at, x in parts:
        mixed[int(at * RATE):int(at * RATE) + len(x)] += x
    return mixed


def noise(seconds, low, high):
    x = rng.standard_normal(int(seconds * RATE))
    f = np.fft.rfftfreq(len(x), 1 / RATE)
    return np.fft.irfft(np.fft.rfft(x) / np.sqrt(1 + (low / np.maximum(f, 1)) ** 6) / np.sqrt(1 + (f / high) ** 6), len(x))


def match():
    """No free recording was found: a rough scrape, the head flaring up, and a small flame that crackles."""
    seconds = 1.9
    t = np.arange(int(seconds * RATE)) / RATE
    rough = np.repeat(rng.random(400), BLOCK)[:len(t)]
    scrape = noise(seconds, 2500, 8000) * np.where(t < 0.16, (t / 0.16) ** 0.5 * (0.3 + rough), 0)
    dying = np.maximum(t - 0.18, 0)
    flare = noise(seconds, 350, 5000) * np.clip((t - 0.13) / 0.05, 0, 1) * (np.exp(-dying / 0.16) + 0.1 * np.exp(-dying / 0.9))
    crackle = np.zeros(len(t))
    for at in 0.3 + rng.random(14) * 1.4:
        start = int(at * RATE)
        crackle[start:start + 300] += rng.standard_normal(300) * np.exp(-np.arange(300) / 50) * 0.12 * rng.random()
    f = np.fft.rfftfreq(len(t), 1 / RATE)
    crackle = np.fft.irfft(np.fft.rfft(crackle) / np.sqrt(1 + (1500 / np.maximum(f, 1)) ** 6) / np.sqrt(1 + (f / 9000) ** 6), len(t))
    x = scrape * 1.1 + flare * 1.5 + crackle
    return x * 0.2 / loudness(x).max()


def slit():
    """No recording was found: a short wet hiss as the blade is drawn, and air and blood after it."""
    t = np.arange(int(0.5 * RATE)) / RATE
    swish = noise(0.5, 1800, 6500) * np.clip(t / 0.03, 0, 1) * np.exp(-np.maximum(t - 0.07, 0) / 0.035)
    bubbles = np.repeat(rng.random(200), BLOCK * 2)[:len(t)]
    wet = noise(0.5, 250, 1500) * np.clip((t - 0.08) / 0.05, 0, 1) * np.exp(-np.maximum(t - 0.13, 0) / 0.12) * (0.25 + bubbles)
    x = swish + wet * 1.1
    return x * 0.2 / loudness(x).max()


def zing(high, low, fall, tumble, seconds, dying):
    """A bullet flying off a hard surface. Its pitch rises a little and then falls from `high` to `low` hertz, and
    flutters as it tumbles, `tumble` times a second."""
    t = np.arange(int(seconds * RATE)) / RATE
    pitch = (low + (high - low) * np.exp(-t / fall)) * (1 + 0.25 * np.exp(-((t - 0.06) / 0.05) ** 2))
    turn = 2 * np.pi * np.cumsum(tumble * (1 - 0.35 * t / seconds)) / RATE
    phase = 2 * np.pi * np.cumsum(pitch * (1 + 0.02 * np.sin(turn))) / RATE + np.cumsum(chance.standard_normal(len(t))) / RATE * 60
    tone = np.sin(phase) + 0.45 * np.sin(2 * phase + 0.6) + 0.22 * np.sin(3 * phase) + 0.1 * np.sin(4.02 * phase)
    hiss = np.convolve(chance.standard_normal(len(t)), np.ones(6) / 6, 'same') * np.sin(phase) * 1.1
    x = (tone * 0.7 + hiss) * (0.55 + 0.45 * np.sin(turn + 1)) * np.clip(t / 0.012, 0, 1) * np.exp(-t / dying) * np.clip((seconds - t) / 0.15, 0, 1)
    for late, gain in ((0.09, 0.22), (0.17, 0.12)):  # echoes
        x[int(late * RATE):] += x[:-int(late * RATE)].copy() * gain
    return x * 0.2 / loudness(x).max()


def level_gain(x):
    """The same as src/lib/audio/levelGain.ts, which evens out all recordings when they are loaded."""
    size = min(int(0.2 * RATE), len(x))
    total = np.cumsum(np.r_[0, x * x])
    loudest = np.sqrt((total[size:] - total[:-size]).max() / size)
    return min(0.12 / loudest, 1.25 / abs(x).max())


def write(name, x):
    peak = abs(x).max()
    x = x * min(1, 0.98 / peak)
    aud.Sound.buffer(x.reshape(-1, 1).astype(np.float32), RATE).write(OUT + name + '.ogg', RATE, 1, aud.FORMAT_S16, aud.CONTAINER_OGG, aud.CODEC_VORBIS, 112000)
    return x


# --- Bullets
for i, chips in enumerate((2, 4, 5, 6, 7, 8)):  # a hard knock, then chips falling
    write(f'hit-concrete-{i}', together(
        layer('qubodupImpactStone.flac', pitch=1.1 + 0.08 * i, seconds=0.12), layer('bfh1_rock_hit_01.ogg', pitch=0.8 + 0.07 * i, gain=0.8),
        (0.03, layer(f'bfh1_rock_falling_0{chips}.ogg', gain=0.4))))
for i in range(5):
    write(f'hit-metal-{i}', layer(f'bfh1_metal_hit_0{i + 2}.ogg'))
SPLINTERS = ((3, 'bfh1_wood_breaking_01'), (4, 'mw_wood_cracking_01'), (7, 'bfh1_wood_breaking_02'), (8, 'mw_wood_cracking_02'), (9, 'mw_wood_cracking_04'), (5, 'mw_wood_cracking_03'))
for i, (knock, crack) in enumerate(SPLINTERS):
    write(f'hit-wood-{i}', together(layer(f'mw_wood_hit_0{knock}.ogg'), layer(crack + '.ogg', gain=0.6)))
for i in range(5):  # our own steps in snow, speeded up, over a dull knock
    write(f'hit-snow-{i}', together(
        layer('mw_wood_hit_09.ogg', pitch=0.85 + 0.05 * i, gain=0.8),
        layer(f'Corsica_S-Walking_on_snow_covered_gravel_and_ice_{11 + i}.flac', pitch=1.5, seconds=0.3, folder=OUT)))
for i in range(2):
    write(f'hit-man-{i}', layer(f'qubodupImpactMeat0{i + 1}.flac', seconds=0.35))

chance = np.random.default_rng(3)
chance.standard_normal(2 * int(5.1 * RATE))  # skips to the ones that were chosen by ear
for i, settings in enumerate(((3900, 2100, 0.22, 60, 0.6, 0.17), (4400, 2500, 0.2, 72, 0.55, 0.15), (3500, 1700, 0.25, 52, 0.7, 0.2), (4800, 2200, 0.3, 66, 0.65, 0.18))):
    write(f'ricochet-{i}', zing(*settings))

# --- Work: for each task its sounds, with the second at which they start
rng.standard_normal(8 * 26400)  # skips to the match that was chosen by ear
WORK = {
    'cut': [
        (1.15, 'cut-bite', layer('kenney_metalLatch.ogg', gain=0.4)),
        (1.97, 'cut-through', together(layer('mw_metal_hit_01.ogg'), layer('kenney_metalClick.ogg', pitch=0.8, gain=0.7), (0.14, layer('rpg80_chain_03.ogg', gain=0.55)))),
    ],
    'shove': [
        (0.75, 'door-shoved', layer('mw_wood_slam_04.ogg', gain=0.8)),
        (1.45, 'door-gives', together(layer('mw_wood_slam_03.ogg'), layer('mw_wood_breaking_01.ogg', gain=0.8), (0.05, layer('sfx100_metal_02.ogg', gain=0.3)))),
    ],
    'placeCharge': [
        (0.35, 'charge-cloth', layer('kenney_cloth1.ogg', gain=0.35)),
        (1.5, 'charge-leather', layer('kenney_handleSmallLeather.ogg', gain=0.3)),
        (2.75, 'charge-down', layer('kenney_bookPlace2.ogg')),
    ],
    'lightFuse': [(1.0, 'match', match())],
    'silence': [
        (0.25, 'knife-seize', together(layer('kenney_cloth1.ogg', gain=0.7), (0.05, layer('qubodupImpactMeat01.flac', pitch=0.8, seconds=0.2, gain=0.35)))),
        (0.74, 'knife-slit', together(slit(), layer('qubodupImpactMeat02.flac', pitch=1.3, seconds=0.15, gain=0.25))),
    ],
}
for task, sounds in WORK.items():
    whole = level_gain(together(*[(at, x) for at, _, x in sounds]))
    for at, name, x in sounds:
        written = write(name, x)
        # So that the sounds of one task keep their loudness beside each other
        volume = whole / level_gain(x)
        print(f'WORK {task}: {name}.ogg at {at}, {len(written) / RATE:.2f} s, volume {volume:.2f} of the task')
