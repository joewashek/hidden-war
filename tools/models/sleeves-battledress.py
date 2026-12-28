"""Sleeves of a British battledress blouse, for the player's arms.

Documented: the Vemork raiders wore British uniform (docs/missions/vemork.md).
Our estimates, to check against photos: the cut, the buttoned cuff and all colours.
"""
import os
import sys

import bpy
import numpy as np

sys.path.append(os.path.dirname(__file__))
import arm_shape as arm
import kit
from arm_shape import MIDDLE, unplace
from face import ease, linear, strands

KHAKI, DARK, WORN = linear(0.40, 0.355, 0.255), linear(0.22, 0.195, 0.14), linear(0.48, 0.43, 0.32)
CUFF, BAND = 25.2, 19.4  # the end of the sleeve, and where the cuff band starts

kit.start()
rig = arm.bones()
cloth = kit.tinted("cloth", 0.02, 0.13, 900.0)
shape = arm.tube([(-32, 6.9, 6.6), (0, 6.6, 6.3), (10, 5.8, 5.3), (17, 5.0, 4.3), (19.2, 4.6, 3.9), (19.6, 3.95, 3.2), (26.2, 3.75, 3.0)], 0.3, seed=1.3)
high = arm.solid("high", shape, cloth)
p = unplace(kit.vertices(high))
color = np.tile(KHAKI, (len(p), 1))
color += (WORN - color) * (strands(p[:, 0] * 0.2, p[:, 1] * 0.2, p[:, 2] * 0.2, 5) * 0.4)[:, None]
for line, strength in ((np.abs(p[:, 1] - BAND), 0.75), (np.abs(p[:, 1] - BAND - 0.6), 0.35), (np.abs(p[:, 1] - CUFF + 0.6), 0.35)):
    color += (DARK - color) * (ease(line, 0.16, 0.04) * strength)[:, None]
color += (DARK - color) * (ease(np.abs(p[:, 0] - MIDDLE - 1), 0.16, 0.04) * (p[:, 2] < 0) * 0.7)[:, None]
kit.tint(high, color)
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.0072, location=arm.place((MIDDLE + 3.3, 22.4, 1.9)), segments=24, ring_count=12)
button = bpy.context.object
button.data.materials.append(cloth)
kit.tint(button, np.tile(linear(0.27, 0.22, 0.15), (len(button.data.vertices), 1)))


def detail(where):
    ahead = unplace(where)[:, 1]
    return np.select([np.abs(ahead - BAND) < 1.5, np.abs(ahead) < 7, ahead < -10], [0.35, 0.6, 1.6], 1.0)


low = kit.simplify("sleeve", high, 520, detail, [arm.cut_at(CUFF), (arm.place((15, -31, 0)), (0, 1, 0))])
kit.bake("sleeves-battledress", [(low, [high, button])], roughness=0.95, reach=0.007, two_sided=True)
arm.dress(rig, low, "sleeves", fingers=False)
kit.finish()
