"""Makes the game's textures from the photos in art/textures/: smaller, evened out so that repeats don't show, and
shifted to the game's cold and muted colours. Also paints the sheet of stains and cracks.

Run from the project folder: blender -b --python tools/build-textures.py
"""
import math
import os

import bpy
import numpy as np

OUT = os.path.abspath('public/assets/textures')
COLD = np.array([0.975, 1.0, 1.035])
# photo, name, width in pixels, average brightness, contrast, how colourful, how much large light and dark patches are evened out
PHOTOS = [
    ('snow_02', 'snow', 512, 0.86, 0.9, 0.3, 0.9),
    ('rock_boulder_dry', 'rock', 512, 0.39, 1.25, 0.3, 0.5),
    ('lichen_rock', 'rock-lichen', 512, 0.33, 0.9, 0.45, 0.6),
    ('concrete_layers_02', 'concrete-boards', 512, 0.47, 1.5, 0.45, 0.4),
    ('dirty_concrete', 'concrete-dirty', 512, 0.44, 1.0, 0.5, 0.5),
    ('concrete_floor_worn_001', 'concrete-floor', 512, 0.36, 2.0, 0.5, 0.6),
    ('red_brick_03', 'brick', 512, 0.34, 0.95, 0.65, 0.4),
    ('weathered_planks', 'planks', 512, 0.33, 1.2, 0.6, 0.6),
    ('rough_wood', 'timber', 512, 0.37, 1.0, 0.55, 0.6),
    ('rusty_metal_04', 'metal-rusty', 512, 0.31, 1.0, 0.7, 0.5),
    ('green_metal_rust', 'metal-painted', 256, 0.34, 1.6, 0.4, 0.6),
    ('corrugated_iron', 'corrugated', 512, 0.46, 1.3, 0.5, 0.6),
    ('plastered_wall_04', 'plaster', 256, 0.52, 1.6, 0.4, 0.6),
    ('Ice003', 'ice', 512, 0.45, 0.9, 0.5, 0.6),
]
HEIGHTS = ('rock', 'rock-lichen')  # these keep their height in the alpha


def load(name):
    path = f'art/textures/{name}_diff_1k.jpg' if name != 'Ice003' else 'art/textures/Ice003_1K-JPG_Color.jpg'
    image = bpy.data.images.load(os.path.abspath(path))
    width, height = image.size
    data = np.empty(width * height * 4, np.float32)
    image.pixels.foreach_get(data)
    return data.reshape(height, width, 4)[:, :, :3].astype(np.float64)


def save(name, picture, kind):
    height, width, channels = picture.shape
    image = bpy.data.images.new(name, width, height, alpha=channels == 4)
    data = np.ones((height, width, 4), np.float32)
    data[:, :, :channels] = np.clip(picture, 0, 1)
    image.alpha_mode = 'CHANNEL_PACKED'
    image.pixels.foreach_set(data.ravel())
    path = f'{OUT}/{name}.{"webp" if kind == "WEBP" else "jpg"}'
    image.file_format = kind
    image.filepath_raw = path
    image.save(filepath=path, quality=92 if kind == "WEBP" else 88)
    print('Wrote', path, os.path.getsize(path) // 1024, 'KB')


def blurred(picture, tiles):
    """Only what is larger than 1/tiles of the picture. Wraps around."""
    y, x = (np.fft.fftfreq(n) * n for n in picture.shape[:2])
    keep = np.exp(-(x[None, :] ** 2 + y[:, None] ** 2) / (2 * tiles ** 2))
    return np.fft.ifft2(np.fft.fft2(picture, axes=(0, 1)) * keep.reshape(keep.shape + (1,) * (picture.ndim - 2)), axes=(0, 1)).real


os.makedirs(OUT, exist_ok=True)
for photo, name, size, bright, contrast, colourful, even in PHOTOS:
    data = load(photo)
    step = data.shape[0] // size
    data = data[:size * step, :size * step].reshape(size, step, size, step, 3).mean((1, 3))
    mean = data.mean((0, 1))
    data = data - (blurred(data, 2.2) - mean) * even
    if name == 'snow':  # dark cracks would be seen to repeat
        grey = data.mean(2, keepdims=True)
        shape = blurred(grey, 60) - blurred(grey, 3)
        data = data - np.sign(shape) * np.maximum(np.abs(shape) - 0.006, 0) * 0.95
        grey = data.mean(2, keepdims=True)
        data = data + np.maximum(grey.mean() - 0.02 - grey, 0) * 0.9
    grey = data.mean(2, keepdims=True)
    data = grey + (data - grey) * colourful
    data = (data - data.mean()) * contrast + bright
    data = data * COLD
    if name in HEIGHTS:
        height = blurred(data.mean(2), 22)  # without the grain, which would look like gravel
        height = (height - height.mean()) / (height.std() * 7) + 0.55
        save(name, np.dstack([data, height]), 'WEBP')
    else:
        save(name, data, 'JPEG')

# Fine grain for close up, from the pits of the concrete. Its average is half grey, which changes nothing.
grain = load('dirty_concrete').mean(2)[:512, :512]
grain = grain - blurred(grain, 14)
grain = np.clip(grain / np.sqrt(np.maximum(blurred(grain ** 2, 10), 1e-7)), -2.5, 2.5)  # as strong everywhere, or the pits would be seen to repeat
y, x = np.mgrid[0:512, 0:512] / 512
side = np.minimum(np.minimum(x, 1 - x), np.minimum(y, 1 - y))
blend = np.clip(side / 0.12, 0, 1)
grain = grain * np.sqrt(blend) + np.roll(grain, (256, 256), (0, 1)) * np.sqrt(1 - blend)  # so that it repeats without a join
grain = 0.5 + grain / grain.std() * 0.09
save('detail', np.repeat(grain[:, :, None], 3, 2), 'JPEG')

# --- stains and cracks: 4 x 4 pictures, in the order of DECALS in src/lib/render/Decals.ts ---
CELL = 256
dice = np.random.default_rng(5)


def noise(across, up=None, octaves=4):
    """Smooth noise around 0.5."""
    total, share, value = 0, 1, np.zeros((CELL, CELL))
    up = up or across
    for _ in range(octaves):
        grid = dice.random((up + 2, across + 2))
        v, u = np.mgrid[0:CELL, 0:CELL] / CELL
        fx, fy = u * across, v * up
        ix, iy = fx.astype(int), fy.astype(int)
        tx, ty = fx - ix, fy - iy
        tx, ty = tx * tx * (3 - 2 * tx), ty * ty * (3 - 2 * ty)
        value += share * ((grid[iy, ix] * (1 - tx) + grid[iy, ix + 1] * tx) * (1 - ty) + (grid[iy + 1, ix] * (1 - tx) + grid[iy + 1, ix + 1] * tx) * ty)
        total, share, across, up = total + share, share / 2, min(across * 2, 250), min(up * 2, 250)
    return value / total


def ramp(low, high, value):
    t = np.clip((value - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


V, U = np.mgrid[0:CELL, 0:CELL] / (CELL - 1)  # V is 1 at the top
X, Y = U * 2 - 1, V * 2 - 1
R = np.hypot(X, Y)
EDGE = ramp(1, 0.8, np.abs(X)) * ramp(1, 0.8, np.abs(Y))


def picture(colour, alpha, shade=None):
    colour = np.broadcast_to(np.array(colour, float), (CELL, CELL, 3)) * (1 if shade is None else shade[:, :, None])
    return np.dstack([colour, np.clip(alpha, 0, 1)])


def streaks(colour, strength, long):
    lines = noise(34, 2, 3)
    reach = (1 - long) + (1 - noise(20, 1, 2)) * long
    return picture(colour, ramp(0.5, 0.68, lines) * ramp(reach - 0.25, reach + 0.3, V) * EDGE * strength + ramp(0.86, 0.97, V) * EDGE * strength * 0.5, 0.8 + noise(20) * 0.4)


def crack(branches):
    near = np.full((CELL, CELL), 9.0)

    def walk(x, y, heading, length, width):
        angle = heading
        for _ in range(int(length * 60)):
            nx, ny = x + math.cos(angle) / 60, y + math.sin(angle) / 60
            dx, dy = nx - x, ny - y
            t = np.clip(((X - x) * dx + (Y - y) * dy) / (dx * dx + dy * dy), 0, 1)
            np.minimum(near, np.hypot(X - x - dx * t, Y - y - dy * t) / width, out=near)
            x, y, angle, width = nx, ny, heading + (angle - heading) * 0.85 + dice.normal(0, 0.3), max(width * 0.988, 0.006)
            if branches and dice.random() < 0.07 and width > 0.009:
                walk(x, y, angle + dice.choice((-1, 1)) * dice.uniform(0.5, 1.2), length * 0.35, width * 0.7)

    walk(-0.75, 0.6, -0.65, 1.7, 0.017)
    if branches:
        walk(-0.1, 0.1, 1.2, 0.8, 0.013)
    return picture((0.05, 0.05, 0.052), (ramp(1.3, 0.5, near) * 0.9 + ramp(5, 1, near) * 0.18) * EDGE)


soft = R + (noise(5) - 0.5) * 0.9
chips = ramp(0.52, 0.56, noise(9, 9, 5) + ramp(0.9, 0.1, R) * 0.16)
puddle = R + (noise(4) - 0.5) * 0.6
cells = [
    streaks((0.09, 0.09, 0.085), 0.75, 0.9),                                                     # grime
    streaks((0.13, 0.12, 0.10), 0.6, 0.6),                                                       # grime-short
    picture((0.10, 0.105, 0.11), ramp(0.95, 0.3, soft) * 0.5 + ramp(0.12, 0.02, np.abs(soft - 0.75)) * 0.3),  # damp
    crack(False),                                                                                # crack
    crack(True),                                                                                 # cracks
    streaks((0.27, 0.13, 0.06), 0.85, 1.0),                                                      # rust
    picture((0.02, 0.02, 0.022), ramp(1.0, 0.1, soft + (0.5 - V) * 0.3) * 0.8),                  # soot
    picture((0.035, 0.034, 0.032), ramp(0.75, 0.6, puddle) * 0.75 + ramp(1, 0.6, puddle) * 0.2), # oil
    picture((0.60, 0.59, 0.57), chips * ramp(1, 0.75, R), 0.75 + noise(30) * 0.5),               # flaked
    picture((0.14, 0.125, 0.11), ramp(0.75, 0.05, V + (noise(16, 6) - 0.5) * 0.9) * ramp(1, 0.75, np.abs(X)) * 0.8),  # splash
    picture((0.13, 0.115, 0.10), ramp(0.46, 0.62, noise(12, 12, 4)) * ramp(1, 0.4, R) * 0.7),    # dirt
    picture((0.80, 0.83, 0.88), ramp(0.75, 0.1, V + (noise(9, 4) - 0.5) * 0.9) * ramp(1, 0.6, np.abs(X))),    # drift: snow blown against a wall
]
sheet = np.zeros((CELL * 4, CELL * 4, 4))
for i, cell in enumerate(cells):
    row, column = divmod(i, 4)
    sheet[row * CELL:(row + 1) * CELL, column * CELL:(column + 1) * CELL] = cell
save('decals', sheet, 'WEBP')
