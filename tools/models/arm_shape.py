"""The arms the player sees as their own: shape, skeleton and how the skin follows the bones.

Everything a mission may change (sleeves, gloves) is made on top of this and moves with the
same bones, so clothes never need animations of their own.

Units are centimetres. Points are (x, forward, up) for a left arm held straight out in front,
palm down, with the elbow at forward = 0. `place` puts it where it belongs, seen from the eye.
"""
import math

import numpy as np
from mathutils import Vector

import kit
from face import ease
from sculpt import Clay, ball, rod

SHOULDER, WRIST, MIDDLE = -31.0, 26.0, 15.0  # MIDDLE is the x the arm lies along
EYE = np.array((1.0, 39.0, -24.0))  # added to every point, so that (0, 0, 0) is the eye
SIDES = (("_l", 1), ("_r", -1))

# finger: knuckle (across, forward), its three lengths, thickness, and how far it fans out in degrees
FINGERS = {
    "index": ((-2.85, 34.9), (4.8, 2.9, 2.5), 0.98, -4), "middle": ((-0.90, 35.4), (5.3, 3.2, 2.6), 1.0, -1),
    "ring": ((1.05, 34.9), (4.9, 3.0, 2.6), 0.95, 3), "little": ((2.80, 33.7), (3.9, 2.3, 2.3), 0.82, 8),
}
THUMB = ((-2.0, 28.2, -0.9), (-4.7, 31.7, -1.5), (-6.2, 34.8, -1.8), (-7.2, 37.6, -1.9))


def finger_joints():
    """{finger: its four points}, in arm centimetres."""
    joints = {}
    for name, ((across, ahead), lengths, _, fan) in FINGERS.items():
        spot = np.array((MIDDLE + across, ahead, 0.25))
        points, droop = [spot], 4.0
        for length in lengths:
            a, b = math.radians(fan), math.radians(droop)
            spot = spot + length * np.array((math.sin(a) * math.cos(b), math.cos(a) * math.cos(b), -math.sin(b)))
            points.append(spot)
            droop += 5.0
        joints[name] = np.array(points)
    joints["thumb"] = np.array(THUMB) + (MIDDLE, 0, 0)
    return joints


JOINTS = finger_joints()


def place(points):
    """Arm centimetres to Blender metres, seen from the eye."""
    p = np.asarray(points, float) + EYE
    return np.stack([p[..., 0], -p[..., 1], p[..., 2]], -1) / 100


def unplace(where):
    p = np.asarray(where, float) * 100
    return np.stack([np.abs(p[..., 0]), -p[..., 1], p[..., 2]], -1) - EYE


def arm(step=0.14, thick=0.0, details=True):
    """Bare forearm and hand. `thick` puts that much of a layer over it, for a glove."""
    clay = Clay((4, SHOULDER * 0.4 if details else 12, -7), (24, 50, 7), step)
    x = MIDDLE

    def oval(ahead, wide, tall, reach):
        return ball((x, ahead, 0), (wide, reach, tall))
    clay.add(rod((x, -14, 0), (x, 6, 0), 4.7, 4.5))
    clay.add(rod((x, 4, 0), (x, 17, 0), 4.5, 3.1), 3)
    clay.add(rod((x - 0.7, 14, 0), (x - 0.75, WRIST, 0), 2.7, 1.95), 2)
    clay.add(rod((x + 0.7, 14, 0), (x + 0.85, WRIST, 0), 2.7, 1.9), 1.5)
    clay.add(ball((x + 2.1, WRIST - 1.6, 0.9), (0.9, 1.2, 0.8)), 1.2)  # the bump of the ulna
    # Palm
    for name, ((across, ahead), _, r, _) in FINGERS.items():
        clay.add(rod((x + across * 0.55, WRIST + 1, 0.1), (x + across, ahead, 0.15), 1.45, r + 0.12), 1.3)
    clay.add(ball((x - 2.1, 30.0, -0.9), (1.8, 3.2, 1.35), (0, 0, 25)), 1.4)
    clay.add(ball((x + 2.3, 29.8, -0.8), (1.4, 3.6, 1.15)), 1.3)
    for name, points in JOINTS.items():
        if name == "thumb":
            clay.add(rod(points[0], points[1], 1.45, 1.12), 1.3)
            clay.add(rod(points[1], points[2], 1.08, 0.98), 0.4)
            clay.add(rod(points[2], points[3] - (points[3] - points[2]) * 0.28, 0.98, 0.82), 0.4)
            continue
        r = FINGERS[name][2]
        end = points[3] - (points[3] - points[2]) * 0.32
        clay.add(rod(points[0], points[1], r + 0.06, r * 0.92), 0.7)
        clay.add(rod(points[1], points[2], r * 0.92, r * 0.84), 0.3)
        clay.add(rod(points[2], end, r * 0.84, r * 0.74), 0.3)
        clay.add(ball(points[1] + (0, 0, 0.12), r * 0.97), 0.5)  # knuckles stand out a little
        clay.add(ball(points[0] + (0, 0, 0.32), r * 1.02), 1.0)
    if details:
        for name, points in JOINTS.items():
            back = np.array((-0.55, -0.1, 0.83)) if name == "thumb" else np.array((0, 0, 1.0))
            r = 1.0 if name == "thumb" else FINGERS[name][2]
            across = np.cross(points[2] - points[1], back)
            across /= np.linalg.norm(across)
            for joint, folds in ((points[1], (-0.28, 0.0, 0.28)), (points[2], (-0.13, 0.13))):
                along = (points[3] - points[1]) / np.linalg.norm(points[3] - points[1])
                for shift in folds:  # the creases over a joint
                    c = joint + along * shift + back * r * 0.99
                    clay.carve(rod(c - across * r * 0.55, c + across * r * 0.55, 0.07), 0.12)
            if name != "thumb":  # sinews to the knuckles
                clay.add(rod((x + (points[0][0] - x) * 0.45, 28.5, 1.15), points[0] + (0, -0.6, 0.72), 0.32), 1.1)
            middle, turn = nail(name)
            inside = lambda px, pf, pz, m=middle, t=turn: ball(m, (r * 0.62, 0.66, 0.35), t)(px, pf, pz)
            clay.carve(inside, 0.05)
            clay.add(ball(middle - back * 0.27, (r * 0.56, 0.6, 0.33), turn))
    if thick:
        clay.d -= np.float32(thick)
    return clay


def nail(name):
    """Middle of the nail and the way it is turned."""
    points = JOINTS[name]
    along = points[3] - points[2]
    r = 0.80 if name == "thumb" else FINGERS[name][2] * 0.76
    back = np.array((-0.55, -0.1, 0.83)) if name == "thumb" else np.array((0, 0.05, 1.0))
    yaw = -math.degrees(math.atan2(along[0], along[1]))
    return points[2] + along * 0.66 + back * r * 0.98, (0, -34 if name == "thumb" else 0, yaw)


# --- bones ---

def bones(rig_name="arms"):
    """The skeleton: two arms with every finger, and what is held. Parts of the weapon that
    move by themselves hang on bones of their own: "loose" for what comes off in the hand, such as a
    magazine or a clip, "load" for the cartridges on that clip, and "bolt". Tools use these for their
    own parts, and "extra" when they have four."""
    here = (Vector((0, 0, 0)), Vector((0, -0.2, 0)))
    made = {"weapon": (None, *here), **{part: ("weapon", *here) for part in ("loose", "load", "bolt", "extra")}}
    for end, sign in SIDES:
        def at(point):
            p = place(point)
            return Vector((p[0] * sign, p[1], p[2]))
        x = MIDDLE
        made["upperarm" + end] = (None, at((x, SHOULDER, 0)), at((x, 0, 0)))
        made["forearm" + end] = ("upperarm" + end, at((x, 0, 0)), at((x, WRIST, 0)))
        # Turns with the hand, so that a sleeve twists along its length and not all at the wrist
        made["twist" + end] = ("forearm" + end, at((x, 13, 0)), at((x, WRIST, 0)))
        made["hand" + end] = ("forearm" + end, at((x, WRIST, 0)), at((x, 34, 0)))
        for name, points in JOINTS.items():
            for i in range(3):
                parent = "hand" if i == 0 else f"{name}{i}"
                made[f"{name}{i + 1}{end}"] = (parent + end, at(points[i]), at(points[i + 1]))
    return kit.skeleton(rig_name, made)


def weights(where, end, fingers=True):
    """How much each bone pulls at each point."""
    p = unplace(where)
    ahead = p[:, 1]
    fore, wrist = ease(ahead, -5, 5), ease(ahead, WRIST - 2.2, WRIST + 1.8)
    twist = ease(ahead, 5, WRIST - 3)
    result = {"upperarm": 1 - fore, "forearm": fore * (1 - wrist) * (1 - twist), "twist": fore * (1 - wrist) * twist, "hand": wrist}
    if fingers:
        gaps = {}
        for name, points in JOINTS.items():
            near = []
            for a, b in zip(points[:-1], points[1:]):
                t = np.clip((p - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)
                near.append(np.linalg.norm(p - a - (b - a) * t[:, None], axis=1))
            gaps[name] = np.min(near, 0)
        closest = np.min(list(gaps.values()), 0)
        for name, points in JOINTS.items():
            mine = (gaps[name] == closest) * (ahead > WRIST)
            bend = []
            for i in range(3):
                along = points[i + 1] - points[i]
                if i:
                    along = along / np.linalg.norm(along) + (points[i] - points[i - 1]) / np.linalg.norm(points[i] - points[i - 1])
                along /= np.linalg.norm(along)
                soft = (1.0 if name != "thumb" else 1.5) if i == 0 else 0.45
                bend.append(ease((p - points[i]) @ along, -soft, soft))
            first = bend[0] * mine
            result[name + "1"], result[name + "2"], result[name + "3"] = first * (1 - bend[1]), first * bend[1] * (1 - bend[2]), first * bend[1] * bend[2]
            result["hand"] = result["hand"] * (1 - first)
    return {name + end: value for name, value in result.items()}


# --- clothes ---

def tube(profile, folds=0.25, step=0.16, seed=0.0):
    """A sleeve from (forward, half width, half height) places, with folds across it."""
    clay = Clay((4, profile[0][0] - 1, -10), (26, profile[-1][0] + 1, 10), step)
    x, f, z = clay.p
    spots, wide, tall = np.array(profile, float).T
    w, h = np.interp(f, spots, wide), np.interp(f, spots, tall)
    around = np.arctan2(z / h, (x - MIDDLE) / w)
    # Folds run across the sleeve at a slant, and gather at the elbow and the cuff
    gather = 0.45 + 0.9 * np.exp(-(f / 7) ** 2) + 0.7 * np.exp(-((f - spots[-1] + 5) / 4) ** 2)
    slant = 1.6 * np.sin(around + 0.5 + seed) + 0.9 * np.sin(2 * around + 1.9 + seed + f * 0.09)
    ripple = np.sin(1.5 * f + slant * 1.7) * 0.6 + np.sin(0.83 * f - slant * 1.3 + 2 + seed) * 0.7
    ripple = np.sign(ripple) * np.abs(ripple) ** 1.3 * (0.55 + 0.45 * np.sin(around * 2 + f * 0.21 + seed))
    clay.d = ((np.sqrt(((x - MIDDLE) / w) ** 2 + (z / h) ** 2) - 1) * np.minimum(w, h) * 0.9 - ripple * folds * gather).astype(np.float32)
    return clay


def cut_at(ahead):
    """Cuts off everything beyond this point on the arm."""
    return place((MIDDLE, ahead, 0)), (0, -1, 0)


# --- from clay to a finished pair ---

def solid(name, clay, material):
    points, quads = clay.polygons()
    return kit.face_out(kit.mesh(name, place(points), [tuple(map(int, q)) for q in quads], material))


def hand_detail(where):
    """Where simplifying may take more (higher) or must keep more (lower)."""
    p = unplace(where)
    joints = np.min([np.linalg.norm(p - q, axis=1) for points in JOINTS.values() for q in points[1:3]], 0)
    tips = np.min([np.linalg.norm(p - points[3], axis=1) for points in JOINTS.values()], 0)
    return np.where(tips < 1.5, 0.15, np.where(joints < 1.1, 0.35, np.where(p[:, 1] > WRIST, 0.7, 1.0)))


def dress(rig, low, name, fingers=True):
    """Mirrors a finished left piece, ties both to the bones and joins them."""
    other = kit.mirrored(low, 0)
    kit.weigh(low, weights(kit.vertices(low), "_l", fingers))
    kit.weigh(other, weights(kit.vertices(other), "_r", fingers))
    import bpy
    kit.select([other, low])
    bpy.ops.object.join()
    made = bpy.context.view_layer.objects.active
    made.name = made.data.name = name
    made["smooth"] = True
    kit.wear(rig, made)
    return made
