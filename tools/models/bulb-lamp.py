"""A bare bulb in a wire cage on its cable. A general prop. It hangs from the origin."""
import math
import os
import sys

from mathutils import Vector

sys.path.append(os.path.dirname(__file__))
import kit
from prop import make, round_


def build(fine, add):
    sides = 24 if fine else 8
    dark = (0.035, 0.035, 0.035)
    add('bulb-lamp', round_([(0.045, 0), (0.045, -0.02), (0.012, -0.035)], sides), dark, 'iron', 0)
    add('bulb-lamp', round_([(0.004, -0.02), (0.004, -0.5)], 8 if fine else 4), dark, 'plain', 0)
    add('bulb-lamp', round_([(0.008, -0.48), (0.022, -0.5), (0.026, -0.57), (0.03, -0.575), (0.03, -0.59)], sides), (0.05, 0.045, 0.04), 'iron', 0.001)
    for k in range(6):
        a = math.pi * k / 3
        path = [Vector((r * math.cos(a), r * math.sin(a), z)) for r, z in ((0.03, -0.585), (0.056, -0.63), (0.058, -0.7), (0.035, -0.755), (0.0, -0.765))]
        add('bulb-lamp', kit.tube('wire', path, 0.0018, 6 if fine else 3), (0.16, 0.16, 0.16), 'iron', 0)
    add('bulb', round_([(0.013, -0.59), (0.016, -0.61), (0.032, -0.65), (0.034, -0.675), (0.02, -0.7), (0.001, -0.708)], 18 if fine else 10), (0.9, 0.88, 0.8), 'plain', 0)


make('bulb-lamp', build, {'bulb': (0, 0, -0.66)}, size=256, reach=0.004)
