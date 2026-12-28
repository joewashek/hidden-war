"""Knitted wool gloves, for the player's hands.

No source read says what the Vemork raiders wore on their hands, so these are our choice.
"""
import os
import sys

import numpy as np

sys.path.append(os.path.dirname(__file__))
import arm_shape as arm
import kit
from arm_shape import unplace
from face import ease, linear, strands

WOOL, DARK = linear(0.36, 0.35, 0.29), linear(0.20, 0.195, 0.16)
CUFF = 18.2  # further in than the bare hands, whose place they take

kit.start()
rig = arm.bones()
wool = kit.tinted("wool", 0.008, 0.16, 1100.0)
high = arm.solid("high", arm.arm(thick=0.24, details=False), wool)
p = unplace(kit.vertices(high))
color = np.tile(WOOL, (len(p), 1))
rows = 0.5 + 0.5 * np.sin(p[:, 0] * 13) * np.sin(p[:, 1] * 15)  # stitches
ribs = 0.5 + 0.5 * np.sin(np.arctan2(p[:, 2], p[:, 0] - arm.MIDDLE) * 26)
cuff = ease(p[:, 1], 27.0, 26.4)
color += (DARK - color) * (0.55 * (1 - cuff) * rows + 0.7 * cuff * ribs)[:, None]
color += (WOOL * 1.25 - color) * (strands(p[:, 0] * 0.4, p[:, 1] * 0.4, p[:, 2] * 0.4, 4) * 0.25)[:, None]
kit.tint(high, color)
low = kit.simplify("glove", high, 860, arm.hand_detail, [(arm.place((15, CUFF, 0)), (0, 1, 0))])
kit.bake("gloves-wool", [(low, [high])], roughness=0.95, reach=0.004)
arm.dress(rig, low, "gloves")
kit.finish()
