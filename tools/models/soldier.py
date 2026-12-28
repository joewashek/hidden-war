"""A German army sentry in greatcoat and steel helmet, with adjustable face and build.

Documented for the M40 greatcoat: field-grey wool, double-breasted with two rows of six
buttons, two slanted pockets, half-belt at the back, large turned-down collar (dealer
descriptions, see docs/missions/vemork.md). Which unit guarded Vemork, and so exactly
what these men wore, is still unknown.
Our guess, to check against photos: helmet outline, pouches, buckle, the bayonet on his
left hip and all sizes.
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

sys.path.append(os.path.dirname(__file__))
import body_shape as body
import face
import kit
from body_shape import BELT, HEM, JOINTS
from face import ease, linear
from head_shape import EYE, EYE_RADIUS, head
from sculpt import Clay, ball, rod
from skeleton import line, out
import skeleton

FACE_TRAITS = ("build", "cheekbones", "jaw", "nose", "brow")
WOOL, WOOL_DARK = linear(0.41, 0.43, 0.37), linear(0.30, 0.32, 0.28)
LEATHER = linear(0.17, 0.14, 0.12)
BOOT = linear(0.105, 0.095, 0.09)
STEEL = linear(0.31, 0.34, 0.31)
METAL = linear(0.50, 0.50, 0.47)


def back(where):
    p = np.asarray(where, float) * 100
    return np.stack([p[..., 0], -p[..., 1], p[..., 2]], -1)


def solid(name, clay, material=None, place=out):
    points, quads = clay.polygons()
    return kit.face_out(kit.mesh(name, place(points), [tuple(map(int, q)) for q in quads], material))


def colored(obj, color):
    kit.tint(obj, np.broadcast_to(color, (len(obj.data.vertices), 3)))
    return obj


# --- weights: which bones move which points ---

def coat_weights(where):
    x, f, z = back(where).T
    side = np.abs(x)
    s, e, h = (np.array(JOINTS[n], float) for n in ("upperarm", "forearm", "hand"))
    p = np.stack([side, f, z], 1)
    along = (p - s) @ (e - s) / np.linalg.norm(e - s) - np.linalg.norm(e - s)  # past the elbow
    # Between the body and the inside of the sleeve, which slopes outwards as it goes down.
    gap = np.where(z < 131, np.maximum(18.5, s[0] + (s[2] - z) * 0.855 - 11), 12.5)
    arm = ease(side, np.where(z < 131, gap, gap - 2.5), np.where(z < 131, gap + 2.5, 22.5))
    fore = ease(along, -4.5, 4.5)
    collar = ease(side, 5, 13) * ease(z, 132, 141) * 0.7
    trunk = {"hips": ease(z, 108, 100), "chest": ease(z, 113, 122)}
    trunk["spine"] = 1 - trunk["hips"] - trunk["chest"]
    result = {name: (1 - arm) * (1 - collar) * value for name, value in trunk.items()}
    # The skirt hangs from the hips and is pushed by whichever leg is under it.
    skirt = ease(z, 98, 66) * 0.9
    for sign, end in ((1, "_l"), (-1, "_r")):
        mine = x * sign > 0
        result["upperarm" + end] = arm * (1 - fore) * mine
        result["forearm" + end] = arm * fore * mine
        result["shoulder" + end] = (1 - arm) * collar * mine
        result["thigh" + end] = result["hips"] * skirt * ease(x * sign, -9, 9)
    result["hips"] = result["hips"] * (1 - skirt)
    return result


def boot_weights(where, end):
    x, f, z = back(where).T
    shin, foot, toe = ease(z, 55, 46), ease(z, 16, 8), ease(f, 6, 10) * (z < 11)
    return {"thigh" + end: 1 - shin, "shin" + end: shin * (1 - foot), "foot" + end: foot * (1 - toe), "toe" + end: foot * toe}


def hand_weights(where, knuckles, end):
    x, f, z = back(where).T
    p = np.stack([np.abs(x), f, z], 1)

    def near(a, b):
        a, b = np.array(a), np.array(b)
        t = np.clip((p - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)
        return np.linalg.norm(p - a - (b - a) * t[:, None], axis=1)

    result = {"hand" + end: np.full(len(p), 1.0)}
    fingers = {"thumb": ("thumb",), "index": ("index",), "grip": ("middle", "ring", "little")}
    gaps = {name: np.min([np.minimum(near(k[0], k[1]), near(k[1], k[2])) for k in (knuckles[m] for m in members)], 0)
            for name, members in fingers.items()}
    closest = np.min(list(gaps.values()), 0)
    for name, members in fingers.items():
        a, b, c = (np.mean([knuckles[m][i] for m in members], 0) for i in range(3))
        mine = gaps[name] == closest
        first = ease((p - a) @ (b - a) / np.linalg.norm(b - a), -0.8, 0.8) * mine
        second = ease((p - b) @ (c - a) / np.linalg.norm(c - a), -0.7, 0.7)
        result[f"{name}1{end}"] = first * (1 - second)
        result[f"{name}2{end}"] = first * second
        result["hand" + end] = result["hand" + end] - first
    return result


def head_weights(where):
    z = back(where)[:, 2]
    up = ease(z, 149, 157)
    return {"neck": 1 - up, "head": up}


# --- painting ---

def collar_part(side, f, z):
    """1 on the turned-down collar."""
    t = np.clip((152.5 - z) / 9.5, 0, 1)
    ring = np.sqrt((side / (8.6 + 4.6 * t)) ** 2 + ((f + 2.2) / (8.8 + 3.4 * t)) ** 2)
    return (ring > 0.93) * (z > 142.2) * (z < 153.5)


def coat_colors(where):
    x, f, z = back(where).T
    rng = np.random.default_rng(4)
    color = np.tile(WOOL, (len(x), 1)) * (0.94 + 0.12 * rng.random(len(x)))[:, None]

    def paint(mask, target, strength=1.0):
        color[:] += (target - color) * (np.clip(mask, 0, 1) * strength)[:, None]

    front, side = f > 2, np.abs(x)
    paint(ease(np.abs(x + 8.6), 0.55, 0.2) * front * (z < 141), WOOL_DARK * 0.45, 0.85)  # edge of the overlap
    paint(ease(np.abs(x), 0.5, 0.2) * (f < -2) * (z < 143) * (side < 3), WOOL_DARK * 0.5, 0.7)  # back seam
    s, e, h = (np.array(JOINTS[n], float) for n in ("upperarm", "forearm", "hand"))
    p = np.stack([side, f, z], 1)
    top = (p - s) @ (e - s) / np.linalg.norm(e - s)
    paint(ease(np.abs(top + 0.5), 0.6, 0.2) * (z > 131) * (side > 12), WOOL_DARK * 0.5, 0.7)  # shoulder seam
    cuff = (p - e) @ (h - e) / np.linalg.norm(h - e) - np.linalg.norm(h - e) * 0.5
    paint(ease(np.abs(cuff + 6.2), 0.6, 0.2) * (side > 30), WOOL_DARK * 0.45, 0.8)  # edge of the cuff
    paint(ease(z, 105, 45), WOOL_DARK, 0.3)  # darker towards the ground
    paint(collar_part(side, f, z), WOOL_DARK, 0.12)
    paint(ease(z, 62, HEM) * (0.5 + 0.5 * face.strands(x * 0.2, f * 0.2, z * 0.2, 3)), linear(0.30, 0.27, 0.22), 0.6)  # mud
    paint(ease(z, HEM + 1.2, HEM + 0.4), WOOL_DARK * 0.5, 0.8)
    return color


def boot_colors(where):
    x, f, z = back(where).T
    color = np.tile(BOOT, (len(x), 1))
    color[z > 39] = WOOL_DARK * 0.6
    # Scuffed toes and heels, and dirt low down
    scuff = np.maximum(ease(f, 13, 19), ease(f, -4, -7)) * ease(z, 9, 5) * 0.35
    color += (linear(0.30, 0.27, 0.24) - color) * scuff[:, None]
    dirt = ease(z, 5, 0.5)[:, None] * 0.6
    return color + (linear(0.36, 0.34, 0.31) - color) * dirt


# --- kit ---

def helmet(name, around, skirt, dome, material=None):
    """A steel helmet in head centimetres: a dome, a short peak over the eyes, and a skirt that
    steps down in front of the ears and flares over them and the neck. It has an inside.
    Returns it with the number of its points that are on the outside."""
    turn = np.arange(around) * 2 * np.pi / around
    back_ = np.abs(np.arctan2(np.sin(turn), np.cos(turn)))  # 0 in front, pi at the back
    low, nape = ease(back_, 0.72, 1.3), ease(back_, 1.8, 2.9)
    rim = 1.9 * (1 - low) + low * (-4.0 - 0.7 * nape)
    spread = 2.4 * (1 - low) + low * (1.5 + 1.4 * nape)
    wide = 1 / np.sqrt((np.sin(turn) / 10.4) ** 2 + (np.cos(turn) / 12.1) ** 2)
    edge, top = 3.8, 14.0  # where the skirt begins, and the crown

    def ring(r, z):
        return np.stack([r * np.sin(turn), -1.0 + r * np.cos(turn), np.broadcast_to(z, turn.shape)], 1)

    down = np.linspace(1, 0, skirt + 1)
    rings = [ring(wide + spread * v ** 1.8, edge + (rim - edge) * v) for v in down]
    rings += [ring(wide * np.cos(a) ** 0.8, edge + (top - edge) * np.sin(a) ** 0.95) for a in np.linspace(0, np.pi / 2, dome + 2)[1:-1]]
    outside = len(rings) * around + 1
    inside = [ring(wide + spread * v ** 1.8 - 0.45, edge + (rim - edge) * v) for v in down]
    points = np.concatenate([*rings, [(0, -1.0, top)], *inside, [(0, -1.0, edge + 2.5)]])
    faces = []

    def strips(first, count):
        for r in range(count - 1):
            for i in range(around):
                a, b = first + r * around + i, first + r * around + (i + 1) % around
                faces.append((a, b, b + around, a + around))

    def fan(first, tip):
        faces.extend((first + i, first + (i + 1) % around, tip) for i in range(around))

    strips(0, len(rings))
    fan((len(rings) - 1) * around, outside - 1)
    strips(outside, len(inside))
    fan(outside + (len(inside) - 1) * around, len(points) - 1)
    faces.extend((i, (i + 1) % around, outside + (i + 1) % around, outside + i) for i in range(around))  # under the rim
    return kit.face_out(kit.mesh(name, face.place(points), faces, material)), outside


def helmet_colors(obj, outside, around):
    """Dull grey-green paint, chipped here and there and rubbed bare along the rim, and dark inside."""
    count = len(obj.data.vertices)
    rng = np.random.default_rng(6)
    color = np.tile(STEEL, (count, 1)) * (0.92 + 0.16 * rng.random(count))[:, None]
    color[rng.random(count) < 0.015] = METAL * 0.6
    color[outside:] = LEATHER * 0.35
    for rim in (0, outside):
        color[rim:rim + around] = METAL * (0.45 + 0.25 * rng.random(around))[:, None]
    return color


def block(name, centre, size, turn_, material=None, bevel=0.0):
    """A box in body centimetres, turned around the upright axis."""
    w, d, h = (v / 200 for v in size)
    corners = [(-w, -d, -h), (w, -d, -h), (w, d, -h), (-w, d, -h)]
    rings = [[Vector(c) + Vector((0, 0, up * 2 * h)) for c in corners] for up in (0, 1)]
    obj = kit.loft(name, rings, material)
    obj.data.shade_flat()
    obj.rotation_euler.z = turn_
    obj.location = out(centre)
    if bevel:
        modifier = obj.modifiers.new("round", "BEVEL")
        modifier.width, modifier.segments = bevel, 2
    kit.select([obj])
    bpy.ops.object.convert(target="MESH")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return obj


def around_waist(clay, angle, z, height):
    """A spot on the coat at an angle from straight ahead, and the way it faces."""
    start = np.array([[math.sin(angle) * 17, math.cos(angle) * 14, z]])
    spot = clay.snap(start, height)
    return spot[0], clay.sample(spot)[1][0]


def belt_band(clay, sides, height, material=None):
    rings = []
    for z in (BELT - 2.2, BELT + 2.2):
        rings.append([Vector(out(around_waist(clay, 2 * math.pi * k / sides, z, height)[0])) for k in range(sides)])
    return kit.loft("belt", rings, material, caps=False)


def rifle_strap(clay, sides, height, material=None):
    """The rifle's sling, over his left shoulder and under his right arm."""
    top, low = np.array((14.5, -1.5, 148.0)), np.array((-17.0, -1.5, 111.0))
    up = (top - low) / np.linalg.norm(top - low)
    across = np.array((up[2], 0, -up[0])) * 1.3
    turns = np.array([2 * math.pi * k / sides for k in range(sides)])[:, None]
    loop = (top + low) / 2 + (top - low) / 2 * np.cos(turns) + np.array((0, 14.0, 0)) * np.sin(turns)
    rings = [clay.snap(loop + side * across, height) for side in (-1, 1)]
    return kit.loft("rifle-strap", [[Vector(p) for p in out(ring)] for ring in rings], material, caps=False)


def chin_strap(clay, material=None):
    path = np.array([(7.7, 0.5, -0.5), (7.0, 1.6, -4.0), (5.9, 2.4, -7.6), (3.6, 3.4, -10.6), (0, 4.0, -11.6)])
    path = np.concatenate([path, path[-2::-1] * (-1, 1, 1)])
    middle = clay.snap(path, 0.25)
    rings = [clay.snap(middle + (0, shift, shift * 0.25), 0.25) for shift in (-0.75, 0.75)]
    count = len(path)
    points = np.concatenate(rings)
    faces = [(i, i + 1, i + 1 + count, i + count) for i in range(count - 1)]
    obj = kit.mesh("strap", face.place(points), faces, material)
    # Facing away from the head
    centre = Vector(face.place((0, 0, -4)))
    if sum(p.normal.dot(p.center - centre) for p in obj.data.polygons) < 0:
        obj.data.flip_normals()
    return obj


def join(name, objects):
    kit.select(objects)
    bpy.ops.object.join()
    made = bpy.context.view_layer.objects.active
    made.name = made.data.name = name
    return made


# --- build ---

kit.start(samples=2)
skin = kit.tinted("skin", 0.035, 0.07, 160)
wool = kit.tinted("wool", 0.02, 0.24, 110, wide=0.07, blotch=0.12)
gear = kit.tinted("gear", 0.02, 0.2, 90)

# Face and bare hands
clay_head = head(0.13)
high_head = solid("high_head", clay_head, skin, face.place)
kit.tint(high_head, face.skin(face.unplace(kit.vertices(high_head))))
low_head = face.simple_head(high_head, 640)
wet = kit.tinted("eye", 0.001, 0.0)
high_eye = face.eyeball("high_eye", 96, 60, wet)
kit.tint(high_eye, face.eye_colors(high_eye))
low_eye = face.eyeball("eye", 8, 2)
layer = low_eye.data.uv_layers.new(name="UVMap")
for loop in low_eye.data.loops:
    co = low_eye.data.vertices[loop.vertex_index].co * 100
    layer.data[loop.index].uv = (0.5 + co.x * 0.045, 0.5 + co.z * 0.045)

clay_hand, knuckles = body.hand()
wrist = np.array(JOINTS["hand"], float)
cuff_cut = [(out(wrist - line * 3), Vector(out(-line)).normalized())]


def hand_detail(where):
    return np.where((back(where) - wrist) @ line > 6, 0.5, 1.0)


bare = solid("bare", clay_hand, skin)
where = back(kit.vertices(bare))
tips = np.min([np.linalg.norm(where - np.array(k[2]), axis=1) for k in knuckles.values()], 0)
cold = ease(tips, 3.0, 0.5)[:, None]
kit.tint(bare, linear(0.76, 0.56, 0.48) * (1 - cold) + linear(0.72, 0.44, 0.38) * cold)
low_bare = kit.simplify("hands-bare", bare, 170, hand_detail, cuff_cut)
kit.bake("soldier-face", [(low_head, [high_head]), (low_eye, [high_eye]), (low_bare, [bare])], roughness=0.75, reach=0.005,
         shares={low_bare: 0.45, low_eye: 1.5})

kit.note("face")

# Coat
clay_coat = body.coat()
high_coat = solid("high_coat", clay_coat, wool)
kit.tint(high_coat, coat_colors(kit.vertices(high_coat)))


def coat_detail(where):
    x, f, z = back(where).T
    elbow = np.linalg.norm(np.stack([np.abs(x), f, z], 1) - np.array(JOINTS["forearm"]), axis=1) < 9
    return np.select([elbow, z > 138, np.abs(x) > 17, z > 100], [0.35, 0.35, 0.6, 0.7], 1.0)


end_of_sleeve = out(wrist - line * 0.9)
low_coat = kit.simplify("coat", high_coat, 820, coat_detail,
                        [(out((0, 0, HEM + 0.6)), (0, 0, -1)), (end_of_sleeve, Vector(out(line)).normalized(), lambda co: co.x > 0.36 and co.z > 0.9)], halves=True)
trim = [high_coat]


def on_coat(x, z, height, facing=1):
    spot = clay_coat.snap(np.array([[x, facing * 13.0, z]]), height)
    return spot[0], clay_coat.sample(spot)[1][0]


for row in range(6):
    for x in (-6.2, 6.2):
        spot, _ = on_coat(x + math.copysign(row < 2, x) * 0.8 * (2 - row), 139 - row * 6.4 - (row > 4) * 3, 0.1)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.0115, location=out(spot), segments=16, ring_count=8)
        button = bpy.context.object
        button.data.materials.append(wool)
        trim.append(colored(button, METAL * 0.8))
for x in (-1, 1):
    ends = [Vector(out(on_coat(x * a, z, 0.1)[0])) for a, z in ((9.5, 97), (12.0, 91), (14.0, 85))]
    trim.append(colored(kit.strap("pocket", ends, out(on_coat(x * 12, 91, 0)[1]), 0.045, 0.005, wool), WOOL * 0.9))
    a, b = (Vector(out(clay_coat.snap(np.array([p]), 0.1)[0])) for p in ((x * 14.5, -1.5, 147), (x * 18.0, -1.5, 145.5)))
    trim.append(colored(kit.strap("shoulder", [a, (a + b) / 2, b], (0, 0, 1), 0.045, 0.005, wool), WOOL * 0.95))
kit.bake("soldier-coat", [(low_coat, trim)], roughness=0.95, reach=0.012, two_sided=True)

kit.note("coat")

# Leather, steel and gloves
high_boot = solid("high_boot", body.boot(), gear)
kit.tint(high_boot, boot_colors(kit.vertices(high_boot)))
low_boot = kit.simplify("boot", high_boot, 170, lambda w: np.where(back(w)[:, 2] < 18, 0.6, 1.0), [(out((0, 0, 56)), (0, 0, 1))])
glove = colored(solid("glove", clay_hand, gear), linear(0.27, 0.28, 0.27))
low_glove = kit.simplify("hands-gloved", glove, 170, hand_detail, cuff_cut)
high_helmet, outside = helmet("high_helmet", 96, 10, 16, gear)
kit.tint(high_helmet, helmet_colors(high_helmet, outside, 96))
low_helmet = helmet("helmet", 16, 2, 3)[0]
high_strap, low_strap = (colored(chin_strap(clay_head, gear), LEATHER), chin_strap(clay_head))
high_strap.modifiers.new("thick", "SOLIDIFY").thickness = 0.002
high_belt, low_belt = colored(belt_band(clay_coat, 72, 0.45, gear), LEATHER), belt_band(clay_coat, 18, 0.5)
high_belt.modifiers.new("thick", "SOLIDIFY").thickness = 0.003
high_sling, low_sling = colored(rifle_strap(clay_coat, 72, 0.45, gear), LEATHER * 1.2), rifle_strap(clay_coat, 20, 0.6)
high_sling.modifiers.new("thick", "SOLIDIFY").thickness = 0.003
boxes = []
for angle in (-0.92, -0.62, -0.33, 0.33, 0.62, 0.92):
    spot, normal = around_waist(clay_coat, angle, BELT - 0.6, 1.9)
    face_way = math.atan2(normal[0], normal[1])
    size = (3.7, 3.4, 6.6)
    flap = around_waist(clay_coat, angle, BELT + 1.2, 2.2)[0]
    boxes.append((block("pouch", spot, size, face_way), [
        colored(block("pouch", spot, size, face_way, gear, 0.003), LEATHER * 1.15),
        colored(block("flap", flap, (4.0, 3.6, 3.4), face_way, gear, 0.002), LEATHER * 1.35)]))
# The bayonet hangs from the belt on his left hip: grip, leather frog and steel scabbard.
for name, z, height, size, color in (("grip", BELT + 6.5, 1.7, (2.4, 2.2, 10.0), linear(0.21, 0.13, 0.09)),
                                     ("frog", BELT - 3.5, 1.4, (4.2, 1.6, 11.0), LEATHER * 1.2),
                                     ("scabbard", BELT - 20, 1.7, (2.7, 1.7, 24.0), STEEL * 0.3)):
    spot, normal = around_waist(clay_coat, 1.3, z, height)
    face_way = math.atan2(normal[0], normal[1])
    boxes.append((block(name, spot, size, face_way), [colored(block(name, spot, size, face_way, gear, 0.004), color)]))
spot, normal = around_waist(clay_coat, 0, BELT, 0.9)
boxes.append((block("buckle", spot, (6.0, 0.8, 4.6), 0), [colored(block("buckle", spot, (6.0, 0.8, 4.6), 0, gear, 0.0015), METAL * 0.55)]))
# Painted as one, which is much quicker. Each box is still eight points in a row.
low_boxes = join("boxes", [low for low, _ in boxes])
high_boxes = [high for _, highs in boxes for high in highs]
kit.bake("soldier-kit", [
    (low_boot, [high_boot]), (low_glove, [glove]), (low_helmet, [high_helmet]), (low_strap, [high_strap]),
    (low_belt, [high_belt]), (low_sling, [high_sling]), (low_boxes, high_boxes),
], roughness=0.55, reach=0.006)

# The top of the boot is always under the coat. Made narrow, it can't poke through when he runs.
shin = np.array(JOINTS["shin"], float)
for vertex in low_boot.data.vertices:
    x, f, z = back(np.array([vertex.co]))[0]
    narrow = 1 - 0.45 * float(ease(z, 43, 54))
    vertex.co = out((shin[0] + (x - shin[0]) * narrow, shin[1] + (f - shin[1]) * narrow, z))

kit.note("kit")

# --- adjustable traits ---

plain = head(0.22)
for trait in FACE_TRAITS:
    changed = head(0.22, **{trait: 1.0})
    for obj in (low_head, low_strap):
        start = face.unplace(kit.vertices(obj))
        moved = changed.snap(start, plain.sample(start)[0]) - start
        # The eyelids must keep fitting the eyes.
        gap = np.linalg.norm(np.abs(start * (1, 0, 0)) + start * (0, 1, 1) - np.array(EYE), axis=1)
        moved *= ease(gap, 1.7, 2.8)[:, None]
        moved = np.where(np.linalg.norm(moved, axis=1)[:, None] > 2.5, 0, moved)
        kit.shape_key(obj, trait, face.place(start + moved))
for name, move in (("shout", face.shouting), ("alarm", face.alarmed)):
    kit.shape_key(low_head, name, move(kit.vertices(low_head)))
    kit.shape_key(low_strap, name, move(kit.vertices(low_strap)))
blink = kit.shape_key(low_head, "blink", face.closed_eyes(kit.vertices(low_head)))
heavy, plain = body.coat(1.0, 0.7), body.coat(0.0, 0.7)
for obj in (low_coat, low_belt, low_sling, low_boxes):
    start = back(kit.vertices(obj))
    if obj is not low_boxes:
        moved = heavy.snap(start, plain.sample(start)[0]) - start
        moved *= ease(start[:, 2], 146, 137)[:, None]  # the top of the collar stays put, to fit his neck
    else:  # stiff things move in one piece
        middle = start.reshape(-1, 8, 3).mean(1)
        moved = np.repeat(heavy.snap(middle, plain.sample(middle)[0]) - middle, 8, axis=0)
    kit.shape_key(obj, "build", out(start + moved))

kit.note("traits")

# --- skeleton ---

rig = skeleton.build(knuckles)

low_eye.data.transform(low_eye.matrix_basis)
low_eye.matrix_basis.identity()
eyes = [low_eye, kit.mirrored(low_eye, 0)]
kit.weigh(low_head, head_weights(kit.vertices(low_head)))
for eye, end in zip(eyes, ("_l", "_r")):
    kit.weigh(eye, {"eye" + end: 1.0})
kit.weigh(low_coat, coat_weights(kit.vertices(low_coat)))
kit.weigh(low_belt, coat_weights(kit.vertices(low_belt)))
kit.weigh(low_sling, coat_weights(kit.vertices(low_sling)))
kit.weigh(low_boxes, coat_weights(np.repeat(kit.vertices(low_boxes).reshape(-1, 8, 3).mean(1), 8, axis=0)))
for obj in (low_helmet, low_strap):
    kit.weigh(obj, {"head": 1.0})


def pair(low, weights):
    other = kit.mirrored(low, 0)
    kit.weigh(low, weights(kit.vertices(low), "_l"))
    kit.weigh(other, weights(kit.vertices(other), "_r"))
    return [other, low]


fingers = lambda where, end: hand_weights(where, knuckles, end)
parts = [
    join("face", [*eyes, low_head]), low_coat, join("helmet", [low_strap, low_helmet]),
    join("hands-bare", pair(low_bare, fingers)), join("hands-gloved", pair(low_glove, fingers)),
    join("gear", [*pair(low_boot, boot_weights), low_boxes, low_belt]),
]
parts.append(low_sling)
low_sling.name = low_sling.data.name = "rifle-strap"
for hard in (parts[2], parts[-2]):  # steel and leather keep their edges
    hard.data.set_sharp_from_angle(angle=math.radians(50))
for part in parts:
    part["smooth"] = True
    kit.wear(rig, part)

# --- the rest of his movements are in soldier-moves.py ---

bpy.context.scene.render.fps = 30
kit.animate("blink", [low_head.data.shape_keys])
for frame, shut in ((1, 0), (3, 1), (4, 1), (8, 0)):
    blink.value = shut
    blink.keyframe_insert("value", frame=frame)
bpy.context.scene.frame_end = 8
bpy.context.scene.frame_set(1)
kit.finish()
