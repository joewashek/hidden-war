"""An enamel lamp on an iron arm, as on factory walls of the time. A general prop. The wall is at y = 0."""
import os
import sys

from mathutils import Vector

sys.path.append(os.path.dirname(__file__))
import kit
from prop import make, round_

OUT = 0.85


def build(fine, add):
    sides = 40 if fine else 14
    dark, enamel = (0.05, 0.055, 0.055), (0.09, 0.115, 0.105)
    add('wall-lamp', round_([(0.07, 0), (0.07, 0.015), (0.03, 0.03)], sides, (0, 0, 0), (0, -1, 0)), dark, 'iron', 0.002)
    path = [(0, 0, 0), (0, -0.25, 0.1), (0, -OUT + 0.18, 0.12), (0, -OUT + 0.04, 0.08), (0, -OUT, 0)]
    add('wall-lamp', kit.tube('arm', [Vector(p) for p in path], 0.013, 12 if fine else 6), dark, 'iron', 0)
    top = (0, -OUT, -0.32)
    add('wall-lamp', round_([(0.03, 0.33), (0.045, 0.31), (0.05, 0.2), (0.075, 0.16), (0.19, 0.09), (0.265, 0.0), (0.272, -0.004), (0.262, -0.002)], sides, top), enamel, 'painted', 0)
    add('wall-lamp', round_([(0.262, -0.002), (0.186, 0.08), (0.07, 0.145), (0.03, 0.15), (0.001, 0.15)], sides, top), (0.62, 0.61, 0.56), 'plain', 0)
    add('bulb', round_([(0.02, 0.14), (0.024, 0.1), (0.055, 0.05), (0.055, 0.02), (0.03, -0.01), (0.001, -0.018)], 20 if fine else 10, top), (0.9, 0.88, 0.8), 'plain', 0)


make('wall-lamp', build, {'bulb': (0, -OUT, -0.28)}, size=256)
