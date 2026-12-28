"""British No. 36 grenade, the "Mills bomb", as a prop. Origin in the middle of the body.

Sources say raiders carried grenades at Vemork but name no type, so this one is our choice. See
docs/missions/vemork.md. Documented: 95 x 55 x 55 mm on an earlier example
(https://col.rct.uk/collection/69499/mills-bomb), grooved cast iron, traces of black shellac.
Our estimates, to check against photos: the number of grooves, the fittings and their sizes.
"""
import math
import os
import sys

import numpy as np
from mathutils import Vector

sys.path.append(os.path.dirname(__file__))
import gun
import kit
from gun import WORN, Gun

SHELLAC, GROOVE = np.array((0.034, 0.028, 0.024)), np.array((0.012, 0.010, 0.009))
FITTING = (0.10, 0.098, 0.092)
BODY = [(-0.0420, 0.0125), (-0.0405, 0.0160), (-0.0350, 0.0208), (-0.0240, 0.0252), (-0.0100, 0.0273), (0.0040, 0.0273), (0.0170, 0.0250), (0.0270, 0.0205), (0.0335, 0.0150), (0.0360, 0.0112)]


def build(fine, materials):
    g = Gun(2 if fine else 1, (0, 0), materials, ["body", "lever", "pin"])
    heights, radii = zip(*BODY)

    sides = 128 if fine else 16
    rings, colors = [], []
    for z in (np.linspace(heights[0], heights[-1], 110) if fine else heights):
        r = np.interp(z, heights, radii)
        ring = []
        for k in range(sides):
            a = 2 * math.pi * k / sides
            cut = 0.0
            if fine and -0.034 < z < 0.030:
                across = abs((z + 0.034) / 0.0128 - round((z + 0.034) / 0.0128)) * 0.0128
                around = abs(a / (math.pi / 4) - round(a / (math.pi / 4))) * math.pi / 4 * r
                cut = max(math.exp(-(across / 0.0013) ** 4), math.exp(-(around / 0.0013) ** 4))
            ring.append(g.at((r - 0.0016 * cut) * math.cos(a), (r - 0.0016 * cut) * math.sin(a), z))
            colors.append(SHELLAC + (GROOVE - SHELLAC) * cut)
        rings.append(ring)
    g.add("body", kit.loft("body", rings, g.metal), colors if fine else SHELLAC)

    def upright(part, profile, color, sides):
        g.add(part, kit.turned("turned", profile, 32 if fine else sides, g.at(0, 0, 0), Vector((0, 0, 1)), g.metal), color)
    upright("body", [(0.0128, -0.0440), (0.0128, -0.0400)], FITTING, 10)
    upright("body", [(0.0112, 0.0340), (0.0112, 0.0400), (0.0085, 0.0420), (0.0085, 0.0455)], SHELLAC, 10)
    upright("body", [(0.0034, 0.0440), (0.0034, 0.0500), (0.0024, 0.0508)], WORN, 8)
    for x in (-1, 1):  # ears that hold the lever
        g.box("body", tuple(sorted((x * 0.0078, x * 0.0104))), (-0.0050, 0.0060), (0.0380, 0.0500), SHELLAC, 0.0008)
    # Screw that closes the filling hole
    g.pin("body", 1, 0.0, 0.0165, 0.0235, [(0.0055, 0), (0.0055, 0.0026)], FITTING, sides=10)

    lever = [(-0.0060, 0.0470), (0.0030, 0.0490), (0.0130, 0.0470), (0.0205, 0.0400), (0.0262, 0.0290), (0.0298, 0.0140), (0.0305, -0.0020), (0.0290, -0.0160), (0.0262, -0.0260)]
    g.band("lever", lever, 0.0130, 0.0016, FITTING)

    # The ring hangs beside the ears, on a pin through both
    g.pin("pin", -1, 0.0, 0.0462, -0.0125, [(0.0012, 0), (0.0012, 0.0265)], WORN, sides=6)
    hang = [g.at(-0.0145 - 0.0018 * math.sin(a), 0.0115 * math.sin(a), 0.0352 + 0.0115 * math.cos(a)) for a in (2 * math.pi * k / (40 if fine else 14) for k in range((40 if fine else 14) + 1))]
    g.add("pin", kit.tube("ring", hang, 0.0011, 10 if fine else 5, g.metal), WORN)
    return g.parts


at = Gun(1, (0, 0), None, []).at
gun.make("grenade", build, {"lever": at(0, -0.0060, 0.0470), "pin": at(0, 0, 0.0462)}, reach=0.0025)
