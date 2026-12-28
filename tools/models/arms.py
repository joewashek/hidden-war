"""The player's bare arms and hands, with the skeleton that all sleeves and gloves share.

Two parts, so that clothes can take their place: "hands" (hidden by gloves) and "forearms"
(hidden by sleeves). Nothing here belongs to one mission, person or uniform.
"""
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

sys.path.append(os.path.dirname(__file__))
import arm_shape as arm
import kit
from arm_shape import JOINTS, WRIST, place, unplace
from face import ease, linear, strands

SKIN, RED, PALE = linear(0.74, 0.55, 0.46), linear(0.70, 0.42, 0.36), linear(0.80, 0.64, 0.56)
NAIL = linear(0.80, 0.60, 0.54)
SEAM = WRIST - 7  # where hands and forearms meet, deep enough in a sleeve that no gap shows when the wrist bends

kit.start()
rig = arm.bones()
skin = kit.tinted("skin", 0.006, 0.05, 260.0)
clay = arm.arm()
high = arm.solid("high", clay, skin)

p = unplace(kit.vertices(high))
color = np.tile(SKIN, (len(p), 1))


def paint(mask, target, strength=1.0):
    color[:] += (target - color) * (np.clip(mask, 0, 1) * strength)[:, None]


# Knuckles and fingertips are redder, the palm and the inside of the arm paler
paint(ease(p[:, 2], 0.2, -1.2), PALE, 0.6)
paint(strands(p[:, 0] * 0.5, p[:, 1] * 0.22, p[:, 2] * 0.5, 3) * (p[:, 2] > 0), RED, 0.22)
for name, points in JOINTS.items():
    for joint, size in ((points[0], 1.7), (points[1], 1.3), (points[2], 1.0)):
        paint(ease(np.linalg.norm(p - joint - (0, 0, 0.7), axis=1), size, 0.3) * (p[:, 2] > joint[2]), RED, 0.35)
    paint(ease(np.linalg.norm(p - points[3], axis=1), 1.8, 0.3), RED, 0.45)
    middle, _ = arm.nail(name)
    q = p - middle
    along = (points[3] - points[2]) / np.linalg.norm(points[3] - points[2])
    t = q @ along
    side = np.linalg.norm(q - t[:, None] * along, axis=1)
    top = clay.sample(p)[1] @ (np.array((-0.55, 0, 0.83)) if name == "thumb" else np.array((0, 0, 1.0))) > 0.55
    size = 0.8 if name == "thumb" else arm.FINGERS[name][2] * 0.78
    paint(ease((t / 0.66) ** 2 + (side / (size * 0.72)) ** 2, 1.1, 0.8) * top, NAIL, 0.9)
    paint(ease((t - 0.56) / 0.1, -0.5, 0.5) * (side < size * 0.6) * top * (t < 0.8), PALE * 1.12, 0.7)
kit.tint(high, color)

low = kit.simplify("skin", high, 1080, arm.hand_detail, [(place((15, -9, 0)), (0, 1, 0))])
kit.bake("skin", [(low, [high])], roughness=0.7, reach=0.004)
whole = arm.dress(rig, low, "hands")

# Cut in two at the wrist, keeping the smooth light across the seam
normals = {tuple(np.round(v.co, 5)): v.normal.copy() for v in whole.data.vertices}
kit.select([whole])
faces = whole.data.polygons
ahead = np.array([unplace(np.array(f.center)[None])[0, 1] for f in faces])
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="DESELECT")
bpy.ops.object.mode_set(mode="OBJECT")
faces.foreach_set("select", ahead < SEAM)
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.separate(type="SELECTED")
bpy.ops.object.mode_set(mode="OBJECT")
other = next(o for o in bpy.context.selected_objects if o is not whole)
other.name = other.data.name = "forearms"
for part in (whole, other):
    part["smooth"] = True
    part.data.shade_smooth()
    part.data.normals_split_custom_set_from_vertices([normals[tuple(np.round(v.co, 5))] for v in part.data.vertices])
kit.finish()
