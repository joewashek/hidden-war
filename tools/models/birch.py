"""Birch without leaves, as in winter: a tall one, and the low many-stemmed kind that grows in the mountains.
Our own shapes, from the general look of the species."""
import math
import os
import sys

from mathutils import Vector

sys.path.append(os.path.dirname(__file__))
import kit
import plant_shape as plants

kit.start()
wood = plants.paint("twigs", (0.080, 0.045, 0.038))


def spray(seed, left):
    """Fine twigs fanning out. Half a picture wide."""
    sprig = plants.Sprig(seed)
    rnd = sprig.random

    def grow(start, angle, length, level):
        steps, here, before = 4, Vector(start), None
        bend = rnd.uniform(-0.12, 0.12)
        for i in range(steps):
            there = here + Vector((math.cos(angle), math.sin(angle), rnd.uniform(-0.05, 0.05))) * length / steps
            if not (left + 0.015 < there.x < left + 0.485 and 0.015 < there.y < 0.485):
                return
            thick = (0.0060, 0.0040, 0.0029, 0.0023)[level]
            sprig.twig(wood, here, there, thick, thick * 0.85)
            if level < 3:
                sprig.snow(here, there, 0.0058 if level else 0.008, 0.42)
            here = there
            angle += bend
            if level < 3:
                for side in (-1, 1):
                    if rnd.random() < 0.85:
                        grow(here, angle + side * math.radians(rnd.uniform(22, 42)), length * rnd.uniform(0.42, 0.62), level + 1)

    grow((left + 0.02, 0.25, 0), 0, 0.42, 0)
    return sprig


twigs = plants.photograph("birch-twigs", [spray(2, 0.0), spray(9, 0.5)])
bark = plants.bark("birch")


def birch(name, seed, stems, x):
    """`stems` are (height, lean outwards in metres)."""
    tree = plants.Plant(seed)
    rnd = tree.random
    for s, (height, lean) in enumerate(stems):
        way = 2 * math.pi * s / len(stems) + rnd.uniform(-0.5, 0.5)
        to = Vector((math.cos(way), math.sin(way), 0))
        sway = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), 0)) * 0.02 * height
        start = to * (0.10 if len(stems) > 1 else 0)

        def trunk(z):
            t = max(z, 0) / height
            return start + to * lean * t ** 0.8 + sway * math.sin(t * 7) + Vector((0, 0, z))

        foot = 0.0095 * height + 0.02
        steps = [-0.25, 0.1, *(height * p for p in (0.12, 0.3, 0.5, 0.7, 0.88, 1.0))]
        tree.limb([trunk(z) for z in steps], [foot * w for w in (1.5, 1.2, 1, 0.84, 0.62, 0.38, 0.18, 0.05)], 7, (0, 0.84))
        count = int(9 + height * 1.4)
        turn = rnd.uniform(0, 6)
        for i in range(count):
            t = 0.27 + 0.70 * i / (count - 1)
            turn += 2.4 + rnd.uniform(-0.4, 0.4)
            out = Vector((math.cos(turn), math.sin(turn), 0))
            base = trunk(height * t)
            length = height * 0.24 * (1.25 - t) * rnd.uniform(0.8, 1.2) + 0.25
            tip = base + out * length * 0.72 + plants.UP * length * 0.95
            tree.limb([base, base.lerp(tip, 0.5) + out * length * 0.08, tip], [foot * 0.30 * (1.2 - t), foot * 0.16 * (1.2 - t), 0.005], 3, (0.80, 0.95))
            middle = trunk(height * t - 0.4)
            for along, size in ((0.45, 0.85), (0.72, 1.0), (0.97, 1.05)):
                size *= 0.55 + height * 0.075
                root = base.lerp(tip, along)
                go = (out * rnd.uniform(0.5, 1.2) + plants.UP * rnd.uniform(0.2, 0.9) + out.cross(plants.UP) * rnd.uniform(-0.8, 0.8)).normalized()
                angle = rnd.uniform(0, 3.14)
                flat = go.cross(plants.UP).normalized()
                side = flat * math.cos(angle) + go.cross(flat) * math.sin(angle)
                left = 0.5 * rnd.randrange(2)
                # The tips hang
                tree.card([root, root + go * size * 0.55, root + go * size * 0.95 - plants.UP * size * 0.22], side, (size,) * 3,
                          (left, 0, left + 0.5, 0.5), middle)
    tree.build(name, [bark, twigs], x)


birch("birch-1", 3, [(10.5, 0.7)], 0)
birch("birch-2", 5, [(5.2, 1.2), (4.4, 1.5), (3.6, 1.3)], 6)
birch("birch-3", 8, [(3.0, 0.8), (2.4, 1.0)], 11)
kit.finish(pictures="WEBP")
