"""One of the prepared charges for the heavy water cells, as a prop.

Documented: 18 charges, one for each cell, each about a foot long, made to size beforehand and
linked together. See docs/missions/vemork.md. No source describes their look, so the wrapping,
colours, bindings and thickness are our choice.
"""
import math
import os
import sys

sys.path.append(os.path.dirname(__file__))
import gun
import kit
from gun import Gun

LENGTH, RADIUS = 0.305, 0.019
WRAP, TWINE, CORD = (0.30, 0.21, 0.115), (0.085, 0.055, 0.028), (0.36, 0.34, 0.29)
BINDINGS = (0.030, 0.108, 0.197, 0.275)


def build(fine, materials):
    g = Gun(2 if fine else 1, (LENGTH / 2, -RADIUS), materials, ["body"])
    stations = [(0.000, 0.55), (0.004, 0.82), (0.018, 0.97), (0.030, 0.93), (0.070, 1.0), (0.108, 0.94), (0.152, 1.0), (0.197, 0.94),
                (0.240, 1.0), (0.275, 0.93), (0.287, 0.97), (0.301, 0.82), (LENGTH, 0.55)]
    # Soft, so it lies a little flat
    g.body("body", [(s, RADIUS * (k * 1.85 - 1), -RADIUS * (1 if k > 0.9 else k ** 0.5), RADIUS * 2.12 * k) for s, k in stations], WRAP, square=2.1, wood=False,
           dent=lambda s: 0.0009)  # the edge of the wrapping
    for s in BINDINGS:
        turns = (-0.0022, 0, 0.0022) if fine else (0,)
        for shift in turns:
            wide, tall = RADIUS * 2.12 * 0.945 / 2, RADIUS * 1.85 * 0.945 / 2
            half = 0.0011 if fine else 0.0032
            g.body("body", [(s + shift + d, tall * 2 - RADIUS + 0.0010, -RADIUS - 0.0002, wide * 2 + 0.0022) for d in (-half, half)],
                   TWINE, square=2.1, steps=2, wood=False)
    # Ends of the cord that links it to the next one
    for end, way in ((0.004, -1), (LENGTH - 0.004, 1)):
        path = [(0.000, 0, 0.000), (0.001, 0.012, -0.0004), (0.004, 0.024, -0.0040), (0.009, 0.035, -0.0095), (0.016, 0.046, -0.0142), (0.025, 0.056, -0.0162), (0.036, 0.064, -0.0164)]
        made = kit.tube("cord", [g.at(way * x, end + way * s, z) for x, s, z in path], 0.0026, 12 if fine else 6, g.metal)
        g.add("body", made, CORD)
    return g.parts


gun.make("charge", build, {}, size=256)
