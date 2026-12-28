"""A heavy water cell, whole and blown open.

Documented: about 50 in tall and 10 in across, stainless steel. See docs/missions/vemork.md.
No source we read describes more, so the flanges, bolts, pipes and feet, and how it tears, are our choice.
"""
import math
import os
import sys

from mathutils import Vector

sys.path.append(os.path.dirname(__file__))
import breakable
import kit
from breakable import jag

R, WALL, BASE, TOP = 0.127, 0.006, 0.08, 1.35
STEEL, IRON, INSIDE, PIPE = (0.33, 0.35, 0.37), (0.055, 0.06, 0.066), (0.10, 0.105, 0.11), (0.16, 0.10, 0.055)


def at(r, a, z):
    return Vector((r * math.cos(a), r * math.sin(a), z))


def ring(r, z, sides):
    return [at(r, 2 * math.pi * k / sides, z) for k in range(sides)]


def build(fine, add):
    sides = 48 if fine else 16

    def flange(part, z):
        add(part, kit.loft("flange", [ring(r, z + h, sides) for r, h in ((R + 0.02, -0.017), (R + 0.02, 0.017))]), IRON)
        if fine:
            for k in range(12):
                a = 2 * math.pi * (k + 0.5) / 12
                add(part, kit.turned("bolt", [(0.008, -0.026), (0.008, 0.026)], 6, at(R + 0.01, a, z), Vector((0, 0, 1))), STEEL)

    def feet(part):
        for k in range(3):
            a = 2 * math.pi * k / 3 + 0.5
            add(part, kit.turned("foot", [(0.014, 0), (0.014, BASE)], 12 if fine else 5, at(R - 0.02, a, 0), Vector((0, 0, 1))), IRON)

    def lid(part):
        flange(part, TOP)
        add(part, kit.loft("lid", [ring(r, TOP + h, sides) for r, h in ((R, 0.01), (R * 0.9, 0.035), (0.03, 0.05))]), STEEL)
        for x, tall in ((0.0, 0.3), (0.06, 0.12)):
            add(part, kit.turned("pipe", [(0.014, 0.03), (0.014, tall)], 16 if fine else 6, Vector((x, 0, TOP)), Vector((0, 0, 1))), PIPE)

    # Whole
    add("intact", kit.loft("shell", [ring(R, BASE, sides), ring(R, TOP, sides)]), STEEL)
    flange("intact", BASE + 0.02)
    flange("intact", 0.72)
    feet("intact")
    lid("intact")

    # What stays on the floor: the bottom, torn open and bent outwards
    def torn(r, extra, sides):
        made = []
        for k in range(sides):
            a = 2 * math.pi * k / sides
            made.append(at(r + 0.02 * (1 + math.sin(a * 3 + 1)), a, 0.33 + jag(a * 2.2, 0.11, 1) * abs(math.sin(a / 2)) + 0.09 * math.sin(a + 0.6) + extra))
        return made

    add("broken", kit.loft("outside", [ring(R, BASE, sides), ring(R, 0.2, sides), torn(R, 0, sides), torn(R - WALL, -0.002, sides)]), STEEL)
    add("broken", kit.loft("inside", [torn(R - WALL, -0.002, sides), ring(R - WALL, 0.2, sides), ring(R - WALL, BASE + 0.02, sides), ring(0.01, BASE + 0.02, sides)][::-1], caps=False), INSIDE)
    flange("broken", BASE + 0.02)
    feet("broken")

    # Torn plates of the wall
    number = 0
    for low, high, seed in ((0.36, 0.82, 0), (0.84, 1.32, 3)):
        for third in range(3):
            number += 1
            start = 2 * math.pi * third / 3 + seed * 0.3
            steps = 20 if fine else 7
            rings = []
            for k in range(steps + 1):
                t = k / steps
                a = start + t * 2 * math.pi / 3 * 0.96
                r = R + 0.03 * math.sin(t * 4 + seed + third)  # bent
                z0, z1 = low + jag(t * 7, 0.05, seed + third), high + jag(t * 7, 0.05, seed + third + 5)
                rings.append([at(r, a, z0), at(r, a, z1), at(r - WALL, a, z1), at(r - WALL, a, z0)])
            add(f"piece-{number}", kit.loft("plate", rings), STEEL)
    lid("piece-7")


breakable.make("cell", build)
