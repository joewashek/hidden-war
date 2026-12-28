"""The soldier's face: his skin, his simple head and his eyes.

An invented face, built from average adult proportions. It is nobody in particular.
"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector

sys.path.append(os.path.dirname(__file__))
import kit
from head_shape import EYE, EYE_RADIUS

NECK = -15.5  # cut off here; the collar hides it
MIDDLE = np.array((0.0, 1.0, 164.5))  # between the eyes, in centimetres from the ground


def place(points):
    """Head centimetres to Blender metres."""
    p = np.asarray(points, float) + MIDDLE
    return np.stack([p[..., 0], -p[..., 1], p[..., 2]], -1) / 100


def unplace(where):
    p = np.asarray(where, float) * 100
    return np.stack([p[..., 0], -p[..., 1], p[..., 2]], -1) - MIDDLE


def linear(*srgb):
    c = np.array(srgb)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def ease(value, low, high):
    t = np.clip((value - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def strands(x, f, z, seed):
    """Uneven streaks, for hair. 0 to 1."""
    rng = np.random.default_rng(seed)
    total = np.zeros_like(x)
    for _ in range(14):
        a, b, c = rng.normal(0, 9, 3)
        total += np.sin(a * x + b * f + c * z * 0.25 + rng.uniform(0, 6))
    return np.clip(0.5 + total / 12, 0, 1)


def skin(points):
    x, f, z = np.abs(points[:, 0]), points[:, 1], points[:, 2]
    color = np.tile(linear(0.78, 0.61, 0.52), (len(x), 1))

    def paint(mask, target, strength=1.0):
        color[:] += (linear(*target) - color) * (np.clip(mask, 0, 1) * strength)[:, None]

    def spot(cx, cf, cz, size):
        return np.exp(-((x - cx) ** 2 + (f - cf) ** 2 + (z - cz) ** 2) / size ** 2)

    def line(points_xz, thick):
        """Closeness to a line drawn on the front of the face."""
        near = np.full(len(x), 1e3)
        for (x1, z1, t1), (x2, z2, t2) in zip(points_xz, points_xz[1:]):
            t = np.clip(((x - x1) * (x2 - x1) + (z - z1) * (z2 - z1)) / ((x2 - x1) ** 2 + (z2 - z1) ** 2), 0, 1)
            gap = np.hypot(x - x1 - (x2 - x1) * t, z - z1 - (z2 - z1) * t) / (t1 + (t2 - t1) * t)
            near = np.minimum(near, gap)
        return ease(near, 1.25, 0.6) * (f > 3) * thick

    # Shading painted in, as if lit from above: it gives the face its depth in any light.
    paint(spot(0, 9.0, 4.6, 3.2), (0.86, 0.69, 0.60), 0.35)  # forehead
    paint(spot(0, 9.6, -1.6, 0.8), (0.87, 0.70, 0.61), 0.35)  # bridge of the nose
    paint(spot(4.6, 6.6, -2.2, 1.5), (0.85, 0.66, 0.58), 0.3)  # top of the cheek
    paint(spot(3.1, 8.0, 0.5, 1.9), (0.50, 0.35, 0.31), 0.5)  # under the brow
    paint(spot(1.25, 8.9, -2.4, 0.95), (0.56, 0.39, 0.34), 0.4)  # side of the nose
    paint(spot(0, 9.6, -4.9, 0.6), (0.50, 0.34, 0.30), 0.45)  # under the nose
    paint(spot(0, 9.0, -8.6, 0.9), (0.54, 0.38, 0.33), 0.35)  # under the lower lip
    paint(spot(5.3, 4.6, -5.6, 2.2), (0.55, 0.39, 0.34), 0.35)  # hollow of the cheek
    paint(line([(1.7, -4.3, 0.3), (2.5, -5.6, 0.3), (2.9, -7.4, 0.25)], 1), (0.52, 0.36, 0.32), 0.4)  # nose to mouth
    paint(ease(z, -10.2, -12.5), (0.50, 0.35, 0.31), 0.5)  # under the jaw
    # Cold night: red cheeks, nose and ears.
    paint(spot(4.4, 7.0, -3.4, 2.3), (0.78, 0.50, 0.44), 0.38)
    paint(spot(0, 11, -3.8, 1.7), (0.77, 0.48, 0.42), 0.45)
    paint(ease(x, 6.9, 7.6) * (np.abs(f) < 4), (0.78, 0.50, 0.44), 0.35)
    paint(spot(7.6, -0.5, -1.4, 0.8) * (x > 7), (0.52, 0.34, 0.30), 0.45)  # hollow of the ear
    # Tired eyes
    paint(spot(2.9, 8.0, -1.3, 1.1), (0.56, 0.40, 0.40), 0.5)
    paint(spot(2.0, 8.2, 0.5, 1.0), (0.60, 0.42, 0.38), 0.45)
    # Stubble: jaw, chin and upper lip
    beard = ease(z, -4.6, -6.6) * ease(z, -13.0, -10.5) * ease(f, 0.5, 3.0)
    beard *= 1 - 0.75 * spot(4.2, 7.0, -4.5, 1.8)
    grain = np.random.default_rng(2).random(len(x))
    paint(beard, (0.40, 0.35, 0.33), 0.38 + 0.34 * grain)
    # Lips
    # Thin and not much redder than his skin, or from a few metres the mouth is a dark dot.
    mouth = line([(0, -6.5, 0.32), (1.3, -6.55, 0.3), (2.3, -6.85, 0.15)], 1) + line([(0, -7.3, 0.42), (2.0, -7.05, 0.2)], 1)
    paint(mouth, (0.69, 0.48, 0.43), 0.6)
    paint(line([(0, -6.88, 0.1), (2.55, -6.92, 0.09)], 1), (0.36, 0.22, 0.2), 0.75)
    # Lashes, and the edge of the lids
    rim = np.sqrt((x - EYE[0]) ** 2 + (f - EYE[1]) ** 2 + (z - EYE[2]) ** 2)
    paint(ease(rim, 1.40, 1.27) * (z > 0.0), (0.16, 0.11, 0.10), 0.9)
    paint(ease(rim, 1.36, 1.25) * (z <= 0.0), (0.42, 0.26, 0.24), 0.7)
    # Eyebrows
    hair = (0.27, 0.20, 0.15)
    paint(line([(1.25, 1.75, 0.42), (3.3, 2.35, 0.42), (5.1, 1.75, 0.2)], 1), hair, 0.55 + 0.4 * grain)
    # Short hair: high at the front, down behind the ears to the nape
    edge = np.where(f > 4.5, 6.6, np.where(f > 1.0, 6.6 - (4.5 - f) * 2.1, np.where(f > -2.6, 0.7, -6.5)))
    side = ease(z - edge - 0.5 * strands(x * 2, f * 2, z, 8), -0.3, 0.9)
    paint(side * (1 - ease(x, 7.1, 7.3) * (z < 1.3)), hair, 0.68 + 0.2 * grain + 0.12 * strands(x, f, z, 7))
    return color


def simple_head(detailed, triangles):
    """The game-sized head, unrolled with the seam down the back."""
    def remove(where):
        x, f, z = (unplace(where) * (1, 1, 1)).T
        face = (f > 4) & (z > -11) & (z < 3.5)
        feature = face & (f > 7 - x * 0.4) & (z > -8.5) & (z < 1.3) & (x < 4.8)
        ear = (x > 6.9) & (z > -5) & (z < 2.5)
        return np.select([feature, face, ear], [0.06, 0.3, 0.25], 1.0)

    def in_socket(where):
        x, f, z = unplace(where).T
        return np.sqrt((x - EYE[0]) ** 2 + (f - EYE[1]) ** 2 + (z - EYE[2]) ** 2) < EYE_RADIUS + 0.06

    head_ = kit.simplify("head", detailed, triangles, remove, [(place((0, 0, NECK)), (0, 0, -1))], in_socket, halves=True)
    bm = bmesh.new()
    bm.from_mesh(head_.data)
    for edge in bm.edges:
        a, b = edge.verts
        middle = unplace(np.array((a.co + b.co) / 2)[None])[0]
        edge.seam = bool(a.co.x == b.co.x == 0 and middle[1] < 3 and middle[2] > NECK + 0.05)
    bm.to_mesh(head_.data)
    bm.free()
    kit.select([head_])
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.unwrap(method="ANGLE_BASED", margin=0.01)
    bpy.ops.object.mode_set(mode="OBJECT")
    favour_face(head_)
    return head_


def favour_face(obj):
    """Turns the unrolled head upright and gives the face most of the texture."""
    layer = obj.data.uv_layers.active.data
    uv = np.empty(len(layer) * 2, np.float32)
    layer.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2)
    where = np.array([obj.data.vertices[loop.vertex_index].co for loop in obj.data.loops])

    def at(x, f, z):  # the spot on the layout nearest a point of the head
        return uv[np.argmin(np.linalg.norm(where - place((x, f, z)), axis=1))]

    middle, up = at(0, 9.5, -3.5), at(0, 9, 5) - at(0, 9, -9.5)
    size = np.linalg.norm(up) / 14.5  # one centimetre
    up /= np.linalg.norm(up)
    right = np.array([up[1], -up[0]])
    if (at(5, 5, -3) - at(-5, 5, -3)) @ right < 0:
        right = -right
    flat = np.stack([(uv - middle) @ right, (uv - middle) @ up], 1) / size
    far = np.linalg.norm(flat, axis=1, keepdims=True)
    flat *= 6 * np.log1p(far / 6) / np.maximum(far, 1e-6)
    flat -= flat.min(0)
    flat /= flat.max()
    layer.foreach_set("uv", flat.astype(np.float32).ravel())


def shouting(where):
    """The jaw swings open around the joint in front of the ears."""
    points = unplace(where)
    x, f, z = points.T
    jaw = np.where(f > 5, ease(z, -6.75, -7.05), ease(z, -5.5, -9.5) * ease(f, -1, 4)) * ease(z, -14.5, -11.5)
    angle = np.radians(-13) * jaw
    df, dz = f - 0.5, z + 2.5
    points[:, 1] = 0.5 + df * np.cos(angle) - dz * np.sin(angle)
    points[:, 2] = -2.5 + df * np.sin(angle) + dz * np.cos(angle)
    return place(points)


def alarmed(where):
    """Raised eyebrows."""
    points = unplace(where)
    x, f, z = points.T
    points[:, 2] += 0.45 * ease(f, 4, 6) * np.exp(-((z - 2.3) / 1.0) ** 2) * ease(np.abs(x), 6, 4)
    return place(points)


def closed_eyes(where):
    """Where the points of the head go when the upper lids slide down over the eyes."""
    points = unplace(where)
    for i, (x, f, z) in enumerate(points):
        across = abs(x) - EYE[0]
        gap = math.sqrt(across ** 2 + (f - EYE[1]) ** 2 + z ** 2)
        lid = 1.55  # how far the closed lid stands out from the middle of the eye
        if f < EYE[1] or abs(across) > 1.4 or gap > 1.5 or not -0.1 < z < 0.75:
            continue
        shut = -0.42 * math.sqrt(max(1 - (across / 1.5) ** 2, 0))
        z = shut + (z - 0.3) * 0.15 if z < 0.45 else 0.15
        points[i] = x, EYE[1] + math.sqrt(max(lid ** 2 - across ** 2 - z ** 2, 0.1)), z
    return place(points)


def eyeball(name, sides, rings, material=None):
    """The front of an eye, looking forward, with its origin in the middle."""
    r = EYE_RADIUS / 100
    points = [Vector((0, -r, 0))]
    for i in range(1, rings + 1):
        a = math.radians(80) * i / rings
        points += [Vector((math.sin(a) * math.cos(b), -math.cos(a), math.sin(a) * math.sin(b))) * r
                   for b in (2 * math.pi * k / sides for k in range(sides))]
    faces = [(0, 1 + k, 1 + (k + 1) % sides) for k in range(sides)]
    for i in range(rings - 1):
        for k in range(sides):
            a, b = 1 + i * sides + k, 1 + i * sides + (k + 1) % sides
            faces.append((a, a + sides, b + sides, b))
    obj = kit.mesh(name, points, faces, material)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    for face in bm.faces:
        if face.normal.dot(face.calc_center_median()) < 0:
            face.normal_flip()
    bm.to_mesh(obj.data)
    bm.free()
    obj.location = place(EYE)
    return obj


def eye_colors(obj):
    p = np.array([v.co for v in obj.data.vertices]) * 100
    out = np.degrees(np.arccos(np.clip(-p[:, 1] / EYE_RADIUS, -1, 1)))
    round_ = np.arctan2(p[:, 2], p[:, 0])
    color = np.tile(linear(0.60, 0.58, 0.56), (len(p), 1))

    def paint(mask, target):
        color[:] += (linear(*target) - color) * mask[:, None]

    paint(ease(out, 35, 62), (0.52, 0.36, 0.33))
    paint(ease(out, 36, 33), (0.10, 0.12, 0.14))
    paint(ease(out, 32, 28) * (0.75 + 0.25 * np.sin(round_ * 17)), (0.30, 0.38, 0.44))
    paint(ease(out, 15, 13), (0.02, 0.02, 0.02))
    color *= (1 - 0.6 * ease(p[:, 2], -0.1, 0.45))[:, None]  # shadow of the upper lid
    glint = np.hypot(p[:, 0] + 0.2, p[:, 2] - 0.2)
    paint(ease(glint, 0.13, 0.08), (0.9, 0.92, 0.95))
    return color
