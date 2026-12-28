"""Pieces of pipe that fit together, side by side in one file, with a radius of 6 cm: "straight" (1 m along x from
the origin), "elbow" (from -x, turning up), "tee", "flange", "bracket" (from a wall behind it) and "valve" with its
"wheel". General props."""
import math
import os
import sys

from mathutils import Vector

sys.path.append(os.path.dirname(__file__))
import kit
from prop import box, make, round_

R = 0.06
PAINT, IRON, RED = (0.17, 0.18, 0.175), (0.075, 0.075, 0.075), (0.2, 0.05, 0.035)


def build(fine, add):
    sides = 32 if fine else 10

    def flange(part, base, axis):
        base, axis = Vector(base), Vector(axis)
        add(part, round_([(R, -0.016), (R + 0.045, -0.016), (R + 0.045, 0.016), (R, 0.016)], sides, base, axis), IRON, 'iron', 0.002)
        if fine:
            across = axis.orthogonal().normalized()
            for k in range(8):
                out = across * math.cos(k * math.pi / 4) + axis.cross(across) * math.sin(k * math.pi / 4)
                add(part, round_([(0.009, -0.026), (0.009, 0.026)], 6, base + out * (R + 0.026), axis), (0.12, 0.1, 0.08), 'rusty', 0)

    add('straight', round_([(R, 0), (R, 1)], sides, (0, 0, 0), (1, 0, 0)), PAINT, 'painted', 0)
    steps = 12 if fine else 5
    bend = [Vector((-0.2, 0, 0))] + [Vector((-0.15 + 0.15 * math.sin(a), 0, 0.15 - 0.15 * math.cos(a))) for a in (math.pi / 2 * k / steps for k in range(steps + 1))] + [Vector((0, 0, 0.2))]
    add('elbow', kit.tube('bend', bend, R, sides), PAINT, 'painted', 0)
    flange('elbow', (-0.19, 0, 0), (1, 0, 0))
    flange('elbow', (0, 0, 0.19), (0, 0, 1))
    add('tee', round_([(R, -0.2), (R, 0.2)], sides, (0, 0, 0), (1, 0, 0)), PAINT, 'painted', 0)
    add('tee', round_([(R, 0), (R, 0.2)], sides), PAINT, 'painted', 0)
    for base, axis in (((-0.19, 0, 0), (1, 0, 0)), ((0.19, 0, 0), (1, 0, 0)), ((0, 0, 0.19), (0, 0, 1))):
        flange('tee', base, axis)
    flange('flange', (0, 0, 0), (1, 0, 0))
    add('bracket', round_([(R + 0.012, -0.02), (R + 0.012, 0.02)], sides, (0, 0, 0), (1, 0, 0)), IRON, 'iron', 0.002)
    add('bracket', box((-0.018, 0.018), (0, 0.2), (-0.012, 0.012)), IRON, 'iron')
    add('bracket', box((-0.05, 0.05), (0.19, 0.2), (-0.07, 0.07)), IRON, 'iron')
    # Valve
    add('valve', round_([(R, -0.17), (R, -0.09), (R + 0.03, -0.05), (R + 0.03, 0.05), (R, 0.09), (R, 0.17)], sides, (0, 0, 0), (1, 0, 0)), IRON, 'painted', 0.002)
    add('valve', round_([(0.07, 0), (0.06, 0.1), (0.085, 0.105), (0.085, 0.125), (0.035, 0.14), (0.03, 0.2), (0.012, 0.21), (0.012, 0.31)], sides), IRON, 'painted', 0.002)
    for x in (-0.16, 0.16):
        flange('valve', (x, 0, 0), (1, 0, 0))
    turns = 32 if fine else 12
    rim = [Vector((0.11 * math.cos(2 * math.pi * k / turns), 0.11 * math.sin(2 * math.pi * k / turns), 0.3)) for k in range(turns + 1)]
    add('wheel', kit.tube('rim', rim, 0.011, 10 if fine else 5), RED, 'painted', 0)
    for k in range(4):
        a = math.pi / 2 * k
        add('wheel', kit.tube('spoke', [Vector((0.01 * math.cos(a), 0.01 * math.sin(a), 0.3)), Vector((0.11 * math.cos(a), 0.11 * math.sin(a), 0.3))], 0.007, 8 if fine else 4), RED, 'painted', 0)
    add('wheel', round_([(0.02, 0.285), (0.02, 0.32)], 12 if fine else 6), RED, 'painted', 0)


make('pipes', build, {'wheel': (0, 0, 0.3)}, loose=True)
