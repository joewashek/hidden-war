"""A short coil of fuse, as a prop.

Documented: Rønneberg cut the fuses short, to about 30 seconds. See docs/missions/vemork.md.
No source describes the fuse itself, so its colour, thickness and length are our choice.
"""
import math
import os
import sys

sys.path.append(os.path.dirname(__file__))
import gun
import kit
from gun import Gun

RADIUS = 0.0028
CORD, TAPE = (0.030, 0.028, 0.026), (0.22, 0.17, 0.10)


def build(fine, materials):
    g = Gun(2 if fine else 1, (0, -RADIUS), materials, ["body"])
    path = []
    count = 120 if fine else 48
    for k in range(count + 1):
        t = k / count
        a = 2 * math.pi * 2.2 * t
        r = 0.052 + 0.007 * t + 0.0022 * math.sin(a * 1.3)
        # Lies on itself where it comes round again
        height = RADIUS * 1.9 * min(max((t - 0.36) / 0.09, 0), 1) * (1 + (t > 0.5) * min((t - 0.5) / 0.3, 0.9))
        path.append(g.at(r * math.cos(a), r * math.sin(a), height))
    out = (g.at(-math.sin(a), math.cos(a), 0) - g.at(0, 0, 0)).normalized()
    for step in (0.02, 0.045, 0.075):  # the loose end comes down to the ground
        p = path[count] + out * step
        p.z = max(path[count].z - step * 0.16, g.at(0, 0, 0).z)
        path.append(p)
    g.add("body", kit.tube("fuse", path, RADIUS, 12 if fine else 6, g.metal), CORD)
    # Bound together in one place
    for shift in ((-0.004, 0, 0.004) if fine else (0,)):
        half = 0.0017 if fine else 0.006
        rings = []
        for d in (-half, half):
            rings.append([g.at(-0.0548 + 0.0060 * math.cos(b), shift + d, 0.0042 + 0.0076 * math.sin(b)) for b in (2 * math.pi * k / 12 for k in range(12))])
        g.add("body", kit.loft("binding", rings, g.metal), TAPE)
    return g.parts


gun.make("fuse", build, {}, size=256, reach=0.002)
