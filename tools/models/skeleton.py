"""The soldier's bones, shared by his model and his movements."""
import numpy as np
from mathutils import Matrix, Vector

import face
import kit
from body_shape import JOINTS
from head_shape import EYE


def out(points):
    """Centimetres (x, forward, up) to Blender metres."""
    p = np.asarray(points, float)
    return np.stack([p[..., 0], -p[..., 1], p[..., 2]], -1) / 100


# The way his left forearm points
line = np.array(JOINTS["hand"], float) - np.array(JOINTS["forearm"], float)
line /= np.linalg.norm(line)


def rifle_at(grip, muzzle, up):
    """Places the rifle: its grip in centimetres, and the ways its muzzle and top point, as (x, forward, up)."""
    m = Vector(out(muzzle)).normalized()
    side = Vector(out(up)).cross(m).normalized()
    return Matrix.Translation(Vector(out(grip))) @ Matrix((side, -m, m.cross(side))).transposed().to_4x4()


# On his back: muzzle by his left shoulder, butt by his right hip. Soldier.ts hangs it the same way.
SLUNG = rifle_at((-10.93, -20.0, 98.1), (0.35, 0, 0.937), (0.937, 0, -0.35))
BOLT = Vector((0, -0.102, 0.052))  # from the grip, where the bolt turns


def build(knuckles):
    at = {name: Vector(out(p)) for name, p in JOINTS.items()}
    bones = {
        "hips": (None, at["hips"], at["spine"]), "spine": ("hips", at["spine"], at["chest"]), "chest": ("spine", at["chest"], at["neck"]),
        "neck": ("chest", at["neck"], at["head"]), "head": ("neck", at["head"], at["head"] + Vector((0, 0, 0.2))),
    }
    for end, sign in (("_l", 1), ("_r", -1)):
        here = {name: Vector((p.x * sign, p.y, p.z)) for name, p in at.items()}
        tip = Vector(out(np.array(JOINTS["hand"]) + line * 9))
        bones.update({
            "shoulder" + end: ("chest", here["shoulder"], here["upperarm"]),
            "upperarm" + end: ("shoulder" + end, here["upperarm"], here["forearm"]),
            "forearm" + end: ("upperarm" + end, here["forearm"], here["hand"]),
            "hand" + end: ("forearm" + end, here["hand"], Vector((tip.x * sign, tip.y, tip.z))),
            "thigh" + end: ("hips", here["thigh"], here["shin"]), "shin" + end: ("thigh" + end, here["shin"], here["foot"]),
            "foot" + end: ("shin" + end, here["foot"], here["toe"]), "toe" + end: ("foot" + end, here["toe"], here["toe"] + Vector((0, -0.08, 0))),
        })
        for name, members in (("thumb", ("thumb",)), ("index", ("index",)), ("grip", ("middle", "ring", "little"))):
            a, b, c = (Vector(out(np.mean([knuckles[m][i] for m in members], 0) * (sign, 1, 1))) for i in range(3))
            bones[f"{name}1{end}"] = ("hand" + end, a, b)
            bones[f"{name}2{end}"] = (f"{name}1{end}", b, c)
        eye = Vector(face.place(np.array(EYE) * (sign, 1, 1)))
        bones["eye" + end] = ("head", eye, eye + Vector((0, -0.03, 0)))
    bones["rifle"] = ("chest", SLUNG.translation.copy(), SLUNG @ Vector((0, -0.2, 0)))
    bones["bolt"] = ("rifle", SLUNG @ BOLT, SLUNG @ (BOLT + Vector((0, -0.05, 0))))
    return kit.skeleton("soldier", bones)
