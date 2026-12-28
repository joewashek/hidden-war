"""The shapes of the soldier below the head, in centimetres from the ground between his feet.

`build` runs from -1 (thin) through 0 to 1 (heavy).
"""
import numpy as np

from sculpt import Clay, ball, rod

# Joints, as (x, forward, z). Those off the middle are his left; the right is mirrored.
JOINTS = {
    "hips": (0, 0, 96), "spine": (0, 0, 108), "chest": (0, -1, 124), "neck": (0, -2.6, 148), "head": (0, -1.6, 155.5),
    "shoulder": (3, -1, 143), "upperarm": (16.8, -1.5, 140.5), "forearm": (35.2, -1.5, 119.0), "hand": (51.2, 1.4, 99.5),
    "thigh": (9.5, 0, 92), "shin": (10, 0.8, 50), "foot": (10.2, -1.5, 10), "toe": (11.3, 11, 3),
}
HEM = 40  # the coat ends here, at mid-calf
BELT = 107


def flare(top, bottom, folds):
    """The skirt of the coat: an oval cone with folds that deepen towards the hem."""
    (z1, x1, f1), (z2, x2, f2) = top, bottom

    def distance(x, f, z):
        t = np.clip((z1 - z) / (z1 - z2), 0, 1.1)
        rx, rf = x1 + (x2 - x1) * t, f1 + (f2 - f1) * t
        around = np.arctan2(x, f)
        wave = np.sin(around * 7 + 0.7) * 0.6 + np.sin(around * 11 + 2.1 + z * 0.02) * 0.4
        size = 1 + folds * t ** 1.5 * wave
        side = (np.sqrt((x / (rx * size)) ** 2 + (f / (rf * size)) ** 2) - 1) * np.minimum(rx, rf)
        return np.maximum(side, z - z1).astype(np.float32)
    return distance


def collar(x, f, z):
    """The wide turned-down part: a short cone resting on the shoulders, open in front."""
    t = np.clip((152.5 - z) / 9.5, 0, 1)
    side = (np.sqrt((x / (8.6 + 4.6 * t)) ** 2 + ((f + 2.2) / (8.8 + 3.4 * t)) ** 2) - 1) * (8.8 + 5 * t)
    ends = np.maximum(z - 152.5, 142.6 - 2.6 * np.clip((f - 4) / 6, 0, 1) - z)
    opening = np.where(f > 3, (0.5 + 0.16 * (152.5 - z)) - x, -9)
    # Solid behind its face: a hollow under it would only paint a dark patch.
    return np.maximum(np.maximum(np.maximum(side - 0.55, -side - 3.5), ends), opening).astype(np.float32)


def creases(clay, centre, reach, along, spacing, depth):
    """Wrinkles in cloth around a joint, running across `along`."""
    x, f, z = clay.p
    a = np.array(along, float) / np.linalg.norm(along)
    gap = np.sqrt((x - centre[0]) ** 2 + (f - centre[1]) ** 2 + (z - centre[2]) ** 2)
    mask = np.clip(1 - gap / reach, 0, 1)
    path = (x - centre[0]) * a[0] + (f - centre[1]) * a[1] + (z - centre[2]) * a[2]
    bend = np.sin(f * 0.35 + x * 0.2) * spacing * 0.5
    clay.d += (depth * mask * np.sin((path + bend) * 2 * np.pi / spacing)).astype(np.float32)


def coat(build=0.0, step=0.6):
    clay = Clay((-62, -21, HEM - 4), (62, 24, 156), step)
    add, carve = clay.add, clay.carve
    b = build
    add(ball((0, 0.5 * b, 127), (17.5 + 1.4 * b, 12 + 1.7 * b, 20)))
    add(ball((0, 1 + 0.9 * b, 111), (15.8 + 1.2 * b, 11.8 + 1.7 * b, 15)), 4)
    add(rod((0, -2.2, 146), (14, -1.6, 140.5), 6.0, 6.0), 3)
    # One broad, flat chest. Two mounds, or a waist much thinner than the chest, look like a woman's figure.
    add(ball((6, 1 + 0.5 * b, 129), (10.5, 9.0 + 1.6 * b, 15)), 4)
    add(flare((BELT, 15.6 + 1.2 * b, 11.9 + 1.4 * b), (HEM, 21.5 + 1.8 * b, 18.5 + 1.8 * b), 0.16), 2)
    # The belt pulls the cloth in, and gathers it into pleats above and below
    x, f, z = clay.p
    body_ = np.abs(x) < 24
    clay.d += (0.9 * np.exp(-((z - BELT) / 2.6) ** 2) * body_).astype(np.float32)
    around = np.arctan2(x, f)
    gathers = np.sin(around * 13 + 0.4) * 0.6 + np.sin(around * 21 + 1.3) * 0.4
    clay.d += (0.5 * gathers * np.exp(-((z - BELT) / 9.0) ** 2) * body_ * (np.abs(around) > 0.5)).astype(np.float32)
    # The pleat down the middle of the back
    clay.d += (0.7 * np.exp(-(x / 0.9) ** 2) * (f < 0) * np.clip((BELT - 3 - z) / 6, 0, 1)).astype(np.float32)
    # Sleeves, with deep turned-back cuffs
    s, e, h = (np.array(JOINTS[name], float) for name in ("upperarm", "forearm", "hand"))
    add(rod(s, e, 6.4 + 0.7 * b, 5.8 + 0.5 * b), 3)
    add(rod(e, h, 6.0 + 0.5 * b, 5.2 + 0.2 * b), 1)
    add(rod(e + (h - e) * 0.5, h - (h - e) * 0.03, 6.2 + 0.3 * b, 6.0 + 0.2 * b), 0.3)
    axis = (h - e) / np.linalg.norm(h - e)
    beyond = (x - h[0]) * axis[0] + (f - h[1]) * axis[1] + (z - h[2]) * axis[2]
    clay.d = np.maximum(clay.d, np.where(x > 30, beyond + 0.5, -99)).astype(np.float32)  # open end of the sleeve
    creases(clay, e, 17, e - s, 4.2, 0.75)
    creases(clay, (s + e) / 2, 11, e - s + np.array((0, 9, 0)), 5.5, 0.4)
    creases(clay, (e + h) / 2, 9, h - e + np.array((0, -7, 0)), 4.6, 0.35)
    creases(clay, s + np.array((-1, 3, -7)), 15, (0.7, 0.2, 0.7), 5.0, 0.6)
    creases(clay, (9, 9, BELT + 9), 15, (0.9, 0, 0.7), 6.0, 0.4)
    creases(clay, (8, -11, 130), 13, (0.5, 0, 1), 6.5, 0.35)
    # Collar, turned down
    add(rod((0, -2.6, 146), (0, -2.0, 152.0), 8.6, 8.0), 0.6)
    carve(rod((0, -2.2, 150.5), (0, -1.5, 162), 6.9, 8.0), 0.2)
    add(collar, 0.3)
    clay.d = np.maximum(clay.d, HEM - z).astype(np.float32)
    return clay


def hand(step=0.2):
    """A left hand in a glove, relaxed, along the line of the forearm."""
    clay = Clay((44, -9, 76), (70, 14, 106), step)
    wrist = np.array(JOINTS["hand"], float)
    along = wrist - np.array(JOINTS["forearm"], float)
    along /= np.linalg.norm(along)
    ahead = np.array((0.0, 1.0, 0.0)) - along * along[1]
    ahead /= np.linalg.norm(ahead)  # towards the thumb
    out = np.cross(ahead, along)
    out *= np.sign(out[0])  # the back of the hand

    def at(down, forward, outward):
        return tuple(wrist + along * down + ahead * forward + out * outward)
    clay.add(rod(at(-5, 0, 0), at(1, 0, 0), 3.0, 2.7))
    for forward, r in ((-2.6, 1.35), (-0.9, 1.5), (0.9, 1.5), (2.5, 1.45)):
        clay.add(rod(at(1.5, forward * 0.6, 0), at(8.6, forward, 0.2), r + 0.15, r), 1.2)
    knuckle = {}
    for name, forward, length, r in (("index", 2.55, 1.0, 1.02), ("middle", 0.85, 1.06, 1.05), ("ring", -0.85, 1.0, 1.0), ("little", -2.45, 0.8, 0.9)):
        a, b_, c, d = at(8.4, forward, 0.2), at(8.4 + 4.3 * length, forward, -0.3), at(8.4 + 6.8 * length, forward, -1.6), at(8.4 + 8.4 * length, forward, -3.0)
        clay.add(rod(a, b_, r + 0.1, r), 0.35)
        clay.add(rod(b_, c, r, r * 0.95), 0.2)
        clay.add(rod(c, d, r * 0.95, r * 0.85), 0.2)
        knuckle[name] = (a, b_, d)
    a, b_, c = at(2.2, 2.4, -0.6), at(6.0, 5.0, -1.8), at(9.6, 5.8, -2.4)
    clay.add(rod(a, b_, 1.6, 1.25), 1.2)
    clay.add(rod(b_, c, 1.2, 0.95), 0.2)
    knuckle["thumb"] = (a, b_, c)
    return clay, knuckle


def boot(step=0.32):
    """A left marching boot and the leg above it."""
    clay = Clay((1, -10, -1), (21, 23, 58), step)
    x, f, z = clay.p
    clay.add(rod((10.0, 0.4, 60), (10.0, 0.2, 40), 7.4, 6.9))  # trouser leg
    clay.add(rod((10.0, -0.4, 39), (10.1, -1.6, 24), 6.7, 5.9), 0.3)  # shaft
    clay.add(rod((10.1, -1.6, 24), (10.2, -1.4, 10), 5.9, 4.7), 1)
    clay.add(ball((10.2, -2.2, 5.0), (3.9, 4.8, 5.6)), 2)
    clay.add(rod((10.4, 1.5, 7.2), (11.2, 11, 4.2), 4.2, 3.6), 2)
    clay.add(ball((11.4, 14.2, 3.6), (4.4, 6.4, 3.5)), 2)
    creases(clay, (10.2, 2, 13), 11, (0, -0.4, 1), 3.4, 0.4)
    # Sole and heel
    clay.d = np.maximum(clay.d, 1.6 - z).astype(np.float32)
    clay.add(lambda x, f, z: np.maximum(np.maximum(ball((11.3, 12.4, 1.2), (4.7, 8.6, 30))(x, f, z), np.abs(z - 1.1) - 0.8), 4.2 - f))
    clay.add(lambda x, f, z: np.maximum(np.maximum(ball((10.3, -2.2, 1.2), (4.1, 5.0, 30))(x, f, z), np.abs(z - 1.5) - 1.5), f - 2.2))
    clay.add(ball((10.7, 3.6, 2.6), (3.2, 5.0, 1.3)), 0.4)
    return clay
