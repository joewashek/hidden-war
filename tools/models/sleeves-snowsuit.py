"""Sleeves of a white snowsuit with a British battledress cuff showing underneath, for the player's arms.

Documented: the Vemork raiders wore white snowsuits over British uniform (docs/missions/vemork.md).
Our estimates, to check against photos: the cut, the gathered cuff and all colours.
"""
import os
import sys

import numpy as np

sys.path.append(os.path.dirname(__file__))
import arm_shape as arm
import kit
from arm_shape import unplace
from face import ease, linear, strands

WHITE, SHADE, DIRT = linear(0.80, 0.81, 0.80), linear(0.55, 0.58, 0.62), linear(0.50, 0.47, 0.40)
KHAKI = linear(0.37, 0.33, 0.24)
CUFF = 23.6

kit.start()
rig = arm.bones()
cloth = kit.tinted("cloth", 0.02, 0.05, 700.0)
serge = kit.tinted("serge", 0.003, 0.13, 900.0)

outer = arm.solid("outer", arm.tube([(-32, 7.4, 7.0), (0, 7.2, 6.8), (10, 6.6, 6.0), (18, 6.0, 5.2), (20.6, 5.4, 4.7), (21.7, 4.6, 3.9), (22.5, 4.4, 3.7), (24.6, 4.8, 4.1)], 0.42), cloth)
p = unplace(kit.vertices(outer))
color = np.tile(WHITE, (len(p), 1))
patches = strands(p[:, 0] * 0.13, p[:, 1] * 0.13, p[:, 2] * 0.13, 8)
color += (SHADE - color) * (0.35 * patches)[:, None]
worn = ease(p[:, 1], 14, 23) * 0.35 + ease(p[:, 2], -2, -6) * 0.25
color += (DIRT - color) * (worn * (0.4 + 0.6 * patches))[:, None]
color += (SHADE * 0.55 - color) * (ease(np.abs(p[:, 0] - arm.MIDDLE - 1), 0.14, 0.03) * (p[:, 2] < 0) * 0.7)[:, None]  # seam
color += (SHADE * 0.6 - color) * (ease(np.abs(p[:, 1] - 22.1), 0.28, 0.08) * 0.8)[:, None]  # drawn in at the wrist
kit.tint(outer, color)

under = arm.solid("under", arm.tube([(16, 3.6, 2.9), (22, 3.5, 2.8), (26.5, 3.45, 2.75)], 0.05), serge)
kit.tint(under, np.tile(KHAKI, (len(under.data.vertices), 1)))


def detail(where):
    ahead = unplace(where)[:, 1]
    return np.select([np.abs(ahead - 22) < 2.5, np.abs(ahead) < 7, ahead < -10], [0.35, 0.6, 1.6], 1.0)


low = kit.simplify("sleeve", outer, 520, detail, [arm.cut_at(CUFF), (arm.place((15, -31, 0)), (0, 1, 0))])
low_under = kit.simplify("cuff", under, 90, None, [arm.cut_at(25.4), (arm.place((15, 21.8, 0)), (0, 1, 0))])
kit.bake("sleeves-snowsuit", [(low, [outer]), (low_under, [under])], roughness=0.95, reach=0.006, two_sided=True)
kit.select([low_under, low])
import bpy  # noqa: E402
bpy.ops.object.join()
arm.dress(rig, low, "sleeves", fingers=False)
kit.finish()
