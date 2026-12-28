"""Scots pine (Pinus sylvestris), three shapes. Our own, from the general look of the species: a bare trunk,
orange higher up, and an open crown of tufts."""
import math
import os
import sys

from mathutils import Vector

sys.path.append(os.path.dirname(__file__))
import kit
import plant_shape as plants

kit.start()
green = plants.paint("needles", (0.050, 0.082, 0.040))
dark = plants.paint("dark-needles", (0.030, 0.052, 0.028))
wood = plants.paint("wood", (0.12, 0.065, 0.038))


def tuft(seed, left):
    """A branching twig with a brush of long needles at every end. Half a picture wide."""
    sprig = plants.Sprig(seed)
    rnd = sprig.random

    def grow(start, angle, length, level):
        end = start + Vector((math.cos(angle), math.sin(angle), rnd.uniform(-0.1, 0.15))) * length
        if not (left + 0.05 < end.x < left + 0.45 and 0.05 < end.y < 0.45):
            return
        sprig.twig(wood, start, end, 0.0045 / (level + 1), 0.002)
        brush = start.lerp(end, 0.35 if level else 0.75)
        for which, spread in ((dark, 58), (green, 32)):
            sprig.needles(which, brush, end, 0.050, 0.0011, 0.0050, spread)
        sprig.snow(brush, end + (end - start).normalized() * 0.022, 0.017, 0.42)
        if level < 3:
            for turn in (-1, 0, 1):
                grow(start.lerp(end, 0.95 if turn == 0 else rnd.uniform(0.5, 0.95)),
                     angle + turn * math.radians(rnd.uniform(32, 56)) + rnd.uniform(-0.15, 0.15), length * rnd.uniform(0.70, 0.95), level + 1)

    grow(Vector((left + 0.02, 0.25, 0)), 0, 0.125, 0)
    return sprig


needles = plants.photograph("pine-needles", [tuft(4, 0.0), tuft(11, 0.5)])
bark = plants.bark("pine")


def pine(name, seed, height, crown, spread, bend, x):
    """`crown` is where the living branches begin, as a part of the height."""
    tree = plants.Plant(seed)
    rnd = tree.random
    way = rnd.uniform(0, 6.28)

    def trunk(z):
        t = max(z, 0) / height
        return Vector((math.cos(way) * bend * math.sin(t * 2.6), math.sin(way) * bend * math.sin(t * 2.2), z))

    foot = 0.0145 * height
    steps = [-0.25, 0.15, 0.7, *(height * s for s in (0.25, 0.45, 0.65, 0.82, 0.96))]
    tree.limb([trunk(z) for z in steps], [foot * w for w in (1.6, 1.2, 1.0, 0.86, 0.74, 0.55, 0.33, 0.1)], 9, (0, 0.8))
    # Dead stubs below the crown
    for _ in range(6):
        z = height * rnd.uniform(0.18, crown)
        angle = rnd.uniform(0, 6.28)
        out = Vector((math.cos(angle), math.sin(angle), rnd.uniform(-0.2, 0.3)))
        tree.limb([trunk(z), trunk(z) + out * rnd.uniform(0.3, 1.0)], [0.022, 0.006], 3, (0.02, 0.1))
    count, turn = 20, 0.0
    for i in range(count):
        t = i / (count - 1)
        z = height * (crown + (0.95 - crown) * t ** 0.85)
        turn += 2.4 + rnd.uniform(-0.3, 0.3)
        out = Vector((math.cos(turn), math.sin(turn), 0))
        length = spread * (0.62 + 0.75 * t) * (1 - t ** 3 * 0.75) * rnd.uniform(0.75, 1.15)
        rise = 0.18 + 0.55 * t + rnd.uniform(-0.1, 0.1)
        base = trunk(z)
        path = [base, base + out * length * 0.5 + plants.UP * length * rise * 0.35, base + out * length + plants.UP * length * rise]
        tree.limb(path, [foot * 0.30 * (1.1 - t * 0.6), foot * 0.18, 0.012], 4, (0.62, 0.78))
        middle = trunk(z - 0.6)
        across = out.cross(plants.UP)
        spots = [(0.40, 0.45), (0.52, -0.5), (0.68, 0.5), (0.80, -0.45), (0.90, 0.4), (1.0, -0.1)]
        for along, aside in spots[0 if length > 1.4 else 2:]:
            size = rnd.uniform(1.15, 1.6)
            root = (path[0].lerp(path[1], along * 2) if along < 0.5 else path[1].lerp(path[2], along * 2 - 1)) - out * 0.15
            go = (out + across * aside * 1.6 + plants.UP * rnd.uniform(0.25, 0.7)).normalized()
            for flat in (0.15, 1.45):
                side = go.cross(plants.UP).normalized() * math.cos(flat) + go.cross(go.cross(plants.UP)).normalized() * math.sin(flat)
                left = 0.5 * rnd.randrange(2)
                tree.card([root, root + go * size * 0.55, root + go * size - plants.UP * size * 0.10], side, (size * 0.95,) * 3,
                          (left, 0.0, left + 0.5, 0.5), middle)
    top = trunk(height * 0.94)
    for k in range(3):
        side = Vector((math.cos(k * 1.05), math.sin(k * 1.05), 0))
        tree.card([top, top + plants.UP * 1.1], side, (1.1, 1.1), (0, 0, 0.5, 0.5), trunk(height * 0.85))
    tree.build(name, [bark, needles], x)


pine("pine-1", 1, 15.0, 0.55, 2.5, 0.25, 0)
pine("pine-2", 7, 11.0, 0.42, 2.6, 0.55, 7)
pine("pine-3", 12, 6.0, 0.25, 1.7, 0.40, 13)
kit.finish(pictures="WEBP")
