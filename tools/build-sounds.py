"""Makes small copies for the game of recordings that are too large to ship. The originals stay in art/sounds/.

Run from the project folder: blender -b --python tools/build-sounds.py
Add -- and part of a name to make only those: blender -b --python tools/build-sounds.py -- wind
"""
import sys

import aud
import numpy as np

OUT = 'public/assets/sounds/sfx/'
# original, copy, seconds to leave out at the start and end, hertz below which there is only rumble, and how hard to
# overdrive it, which makes deep bass heard on small speakers (0 is not)
SOUNDS = [
    ('437058__samuelgremaud__river-2.wav', 'river-rapids.ogg', 0.1, 1.2, 40, 0),
    ('824262__jonathan_valdes__river.wav', 'river-calm.ogg', 2.8, 0.3, 150, 0),
    ('760509__samsterbirdies__astronomical-explosion.flac', 'explosion-fuel.ogg', 0, 3.2, 45, 5),
]
# original and copy, only made smaller: same length, loudness and stereo
SMALLER = [
    ('117136__cobratronik__wind__artic__cold.wav', 'wind.ogg'),
]

only = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else ''

for source, name in SMALLER:
    if only not in name:
        continue
    sound = aud.Sound('art/sounds/' + source)
    rate, channels = int(sound.specs[0]), int(sound.specs[1])
    sound.write(OUT + name, rate, channels, aud.FORMAT_S16, aud.CONTAINER_OGG, aud.CODEC_VORBIS, 128000)
    print('Wrote', OUT + name)

for source, name, start, end, rumble, drive in SOUNDS:
    if only not in name:
        continue
    sound = aud.Sound('art/sounds/' + source)
    rate = int(sound.specs[0])
    mono = sound.data().mean(axis=1)[int(start * rate):]
    mono = mono[:len(mono) - int(end * rate)]
    # Twice, for a steeper cut
    clean = aud.Sound.buffer(mono.reshape(-1, 1).astype(np.float32), rate).highpass(rumble).highpass(rumble)
    samples = clean.data()
    if drive:
        samples = np.tanh(samples / abs(samples).max() * drive)
    samples = (samples * (0.7 / abs(samples).max())).astype(np.float32)
    aud.Sound.buffer(samples, rate).write(OUT + name, rate, 1, aud.FORMAT_S16, aud.CONTAINER_OGG, aud.CODEC_VORBIS, 96000)
    print('Wrote', OUT + name, round(len(samples) / rate, 1), 's')
