"""A folded cloth pad.

Documented: Haukelid had pads ready for the guards at Vemork. See docs/missions/vemork.md.
No source describes them, so the size, folds and colour are our choice.
"""
import math
import os
import sys

sys.path.append(os.path.dirname(__file__))
import gun
from gun import Gun

CLOTH = (0.50, 0.475, 0.42)


def build(fine, materials):
    g = Gun(2 if fine else 1, (0.050, 0), materials, ["body"])
    # Three soft layers, each a little smaller and not quite straight on the one below
    count = 40 if fine else 12
    for low, tall, start, end, wide, wave in ((0.0000, 0.0065, 0.000, 0.100, 0.102, 0.0), (0.0042, 0.0065, 0.002, 0.098, 0.099, 1.7), (0.0084, 0.0070, 0.004, 0.095, 0.095, 3.1)):
        stations = []
        for k in range(count + 1):
            t = (1 - math.cos(math.pi * k / count)) / 2  # closer together at the ends
            full = max(1 - abs(2 * t - 1) ** 7, 0.02) ** 0.5
            sag = 0.0009 * math.sin(t * 8 + wave) + (0.0003 * math.sin(t * 31 + wave * 5) if fine else 0)
            middle = low + tall / 2
            stations.append((start + (end - start) * t, middle + tall / 2 * full + sag, middle - tall / 2 * full + (sag if low else 0), wide * (0.93 + 0.07 * full) + 0.0018 * math.sin(t * 9 + wave)))
        g.body("body", stations, CLOTH, square=4.0, steps=90, wood=False)
    return g.parts


gun.make("cloth-pad", build, {}, size=256, reach=0.003)
