"""The shape of a Karabiner 98k, shared by the player's rifle and the guards' simpler one.

Documented (https://en.wikipedia.org/wiki/Karabiner_98k, https://panzerworld.com/karabiner-98-k):
1,110 mm long with a 600 mm barrel, laminated wooden stock, steel buttplate, turned-down bolt
handle, tangent rear sight, hooded front sight, bayonet lug with a short cleaning rod through
it, and a metal disc in the butt.
Sights, bands, slot and disc are placed from a photo by the Swedish Army Museum
(https://commons.wikimedia.org/wiki/File:Kar_98K_mod01_noBG.png). Widths and the sling are estimates.

Points are given as (sideways, distance from the butt, height above the middle of the barrel).
The origin ends up where the right hand grips. The muzzle points forwards, to -Y.
"""
import math

import bpy
import numpy as np
from mathutils import Vector

import gun
import kit

LENGTH, CHAMBER = 1.110, 0.510
GRIP, GRIP_HEIGHT = 0.30, -0.052
BOLT = 0.402  # where the handle leaves the bolt
WOOD, WOOD_DARK = (0.17, 0.075, 0.032), (0.13, 0.055, 0.024)
BLUED, WORN, LEATHER = (0.05, 0.054, 0.062), (0.25, 0.245, 0.235), (0.085, 0.045, 0.022)

# distance, top, bottom, width
STOCK = np.array([
    (0.000, -0.052, -0.176, 0.040), (0.040, -0.049, -0.171, 0.043), (0.120, -0.044, -0.148, 0.043),
    (0.200, -0.039, -0.122, 0.042), (0.262, -0.036, -0.103, 0.041), (0.290, -0.033, -0.088, 0.041),
    (0.330, -0.021, -0.066, 0.043), (0.365, -0.009, -0.058, 0.049), (0.400, -0.005, -0.057, 0.053),
    (0.510, -0.004, -0.056, 0.053), (0.560, -0.002, -0.047, 0.050), (0.700, -0.002, -0.040, 0.044),
    (0.885, -0.002, -0.034, 0.036), (1.012, -0.002, -0.030, 0.030)])
STATIONS = {0: [0, .12, .262, .33, .4, .51, .7, 1.012],
            1: [0, .012, .04, .12, .2, .262, .29, .31, .33, .365, .4, .51, .56, .7, .885, 1.004, 1.012],
            2: np.linspace(0, 1.012, 118)}
SIDES = {0: 6, 1: 12, 2: 40}
ROUND = {0: 6, 1: 12, 2: 40}


def at(x, s, z):
    return Vector((x, GRIP - s, z - GRIP_HEIGHT))


def stock_at(s):
    """Top, bottom and width of the stock, curving smoothly between the measured places."""
    d = STOCK[:, 0]
    i = int(np.clip(np.searchsorted(d, s) - 1, 0, len(d) - 2))
    slopes = np.gradient(STOCK[:, 1:], d, axis=0)
    h = d[i + 1] - d[i]
    t = (s - d[i]) / h
    return ((2 * t**3 - 3 * t**2 + 1) * STOCK[i, 1:] + (t**3 - 2 * t**2 + t) * h * slopes[i]
            + (3 * t**2 - 2 * t**3) * STOCK[i + 1, 1:] + (t**3 - t**2) * h * slopes[i + 1])


def oval(s, top, bottom, width, sides, square=2.7, dent=0.0):
    points = []
    for k in range(sides):
        a = 2 * math.pi * (k + 0.5) / sides
        c, v = math.cos(a), math.sin(a)
        x = width / 2 * math.copysign(abs(c) ** (2 / square), c)
        z = (top + bottom) / 2 + (top - bottom) / 2 * math.copysign(abs(v) ** (2 / square), v)
        x -= math.copysign(dent * math.exp(-((z - (top * 0.65 + bottom * 0.35)) / 0.005) ** 2), x)
        points.append(at(x, s, z))
    return points


def box(name, x, s, z, material=None, bevel=0.0):
    """A block between two values on each axis."""
    corners = [(a, b) for a, b in ((x[0], z[0]), (x[1], z[0]), (x[1], z[1]), (x[0], z[1]))]
    made = kit.loft(name, [[at(a, d, b) for a, b in corners] for d in s], material)
    if bevel:
        made.modifiers.new("round", "BEVEL").width = bevel
    return made


def round_bar(name, profile, sides, material=None, height=0.0):
    """(radius, distance) points turned around the barrel's line, or a line `height` above it."""
    return kit.loft(name, [[at(r * math.cos(a), s, height + r * math.sin(a))
                            for a in (2 * math.pi * k / sides for k in range(sides))] for r, s in profile], material)


def build(level, wood=None, metal=None):
    """Lists of parts by name. Level 0 is for guards, 1 for the player, 2 is painted onto those."""
    sides, circle, fine = SIDES[level], ROUND[level], level == 2
    parts = {"rifle": [], "bolt": [], "trigger": [], "sling": []}

    def add(where, obj, color):
        if fine:
            kit.tint(obj, np.tile(color, (len(obj.data.vertices), 1)))
            obj = kit.crisp(obj)
        parts[where].append(obj)
        return obj

    def grooved(s):  # finger grooves along the fore-end
        return 0.0022 * float(np.clip(min(s - 0.565, 0.735 - s) / 0.02, 0, 1)) if fine else 0

    add("rifle", kit.loft("stock", [oval(s, *stock_at(s), sides, dent=grooved(s)) for s in STATIONS[level]], wood), WOOD)
    # The wooden cover over the barrel, from the rear sight to the front band
    cover = {0: [.694, .885], 1: [.694, .702, .80, .885], 2: np.linspace(.694, .885, 30)}[level]
    add("rifle", kit.loft("cover", [oval(s, 0.0185 - 0.012 * (s - 0.66), -0.012, 0.037 - 0.022 * (s - 0.66), sides, 2.1) for s in cover], wood), WOOD)

    barrel = [(0.0165, 0.500), (0.0165, 0.546), (0.0148, 0.552), (0.0138, 0.690), (0.0105, 0.750), (0.0086, 1.000), (0.0078, 1.108), (0.0062, LENGTH)]
    if level == 0:
        barrel = [barrel[i] for i in (0, 2, 4, 7)]
    add("rifle", round_bar("barrel", barrel, circle, metal), BLUED)
    if level:
        muzzle = round_bar("muzzle", [(0.0040, LENGTH - 0.002), (0.0040, LENGTH + 0.0004)], circle, metal)
        add("rifle", muzzle, (0.004, 0.004, 0.004))
    # Receiver: the ring, the bridge behind the opening, and the low walls between
    add("rifle", round_bar("ring", [(0.0172, 0.492), (0.0178, 0.496), (0.0178, 0.540), (0.0168, 0.546)][:: 1 if level else 3], circle, metal), BLUED)
    add("rifle", round_bar("bridge", [(0.0150, 0.372), (0.0170, 0.380), (0.0170, 0.412), (0.0165, 0.416)][:: 1 if level else 3], circle, metal), BLUED)
    add("rifle", box("walls", (-0.0168, 0.0168), (0.36, 0.5), (-0.016, -0.001 if level else 0.004), metal, 0.002 if fine else 0), BLUED)

    # Underneath: magazine plate and trigger guard
    add("rifle", box("floorplate", (-0.0125, 0.0125), (0.385, 0.515), (-0.0605, -0.05), metal, 0.002 if fine else 0), BLUED)
    steps = {0: 3, 1: 7, 2: 24}[level]
    loop = [at(0, 0.350 - 0.036 * math.cos(a) + 0.0, -0.056 - 0.026 * math.sin(a) ** 0.6 if 0 < a < math.pi else -0.056)
            for a in (math.pi * k / steps for k in range(steps + 1))]
    add("rifle", kit.strap("guard", loop, Vector((0, 0, -1)), 0.011, 0.0028, metal), BLUED)

    # Buttplate, bands, bayonet lug and cleaning rod
    add("rifle", kit.loft("buttplate", [oval(s, t + 0.0008, b - 0.0008, w + 0.0016, sides) for s in (-0.0015, 0.004) for t, b, w in [stock_at(0)]], metal), BLUED)
    for start, end in ((0.880, 0.894), (0.968, 1.014)):
        rings = []
        for s in (start, end):
            _, bottom, width = stock_at(s)
            rings.append(oval(s, 0.0168, bottom - 0.0012, width + 0.003, sides, 2.4))
        add("rifle", kit.loft("band", rings, metal), BLUED)
    add("rifle", box("lug", (-0.007, 0.007), (1.006, 1.040), (-0.0255, -0.0125), metal, 0.0015 if fine else 0), BLUED)
    add("rifle", round_bar("rod", [(0.0028, 1.00), (0.0028, 1.052), (0.0036, 1.054), (0.0036, 1.064)][:: 1 if level else 3], 6 if level < 2 else 20, metal, -0.0185), WORN)

    # Sights: a ramp with its leaf and slider, and a blade under a hood
    ramp = [(0.602, 0.021), (0.622, 0.024), (0.695, 0.019)]
    add("rifle", kit.loft("rear-sight", [[at(x, s, z) for x, z in ((-0.0085, 0.006), (0.0085, 0.006), (0.0085, h), (-0.0085, h))] for s, h in ramp], metal), BLUED)
    if level:
        add("rifle", box("leaf", (-0.0062, 0.0062), (0.606, 0.690), (0.0235, 0.0258), metal), BLUED)
        for x in (-1, 1):
            add("rifle", box("notch", tuple(sorted((x * 0.0014, x * 0.0062))), (0.606, 0.610), (0.0255, 0.0300), metal), BLUED)
        add("rifle", box("slider", (-0.0105, 0.0105), (0.640, 0.650), (0.0225, 0.0275), metal), BLUED)
        add("rifle", box("blade", (-0.0009, 0.0009), (1.079, 1.091), (0.006, 0.0225), metal), BLUED)
    add("rifle", box("front-base", (-0.0048, 0.0048), (1.068, 1.098), (0.0, 0.0125), metal), BLUED)
    hood = 4 if level == 0 else 8 if level == 1 else 24
    arch = [at(0.0088 * math.cos(a), 1.084, 0.0165 + 0.0125 * math.sin(a)) for a in (math.pi * (k / hood * 1.3 - 0.15) for k in range(hood + 1))]
    if level:
        rings = []
        for s, grow in ((1.069, 1), (1.097, 1), (1.097, 0.86), (1.069, 0.86)):
            rings.append([Vector((p.x * grow, GRIP - s, (p.z - at(0, 0, 0.0165).z) * grow + at(0, 0, 0.0165).z)) for p in arch])
        faces, count = [], len(arch)
        for r in range(4):
            faces += [(r * count + i, r * count + i + 1, (r + 1) % 4 * count + i + 1, (r + 1) % 4 * count + i) for i in range(count - 1)]
        faces += [(0, count, 2 * count, 3 * count), tuple(count - 1 + count * r for r in (3, 2, 1, 0))]
        add("rifle", kit.face_out(kit.mesh("hood", [p for ring in rings for p in ring], faces, metal)), BLUED)
    else:
        add("rifle", box("hood", (-0.0075, 0.0075), (1.069, 1.097), (0.0125, 0.027), metal), BLUED)
    # The disc in the butt goes right through it
    for x in (-1, 1):
        if level:
            disc = kit.turned("disc", [(0.0115, 0), (0.0112, 0.0012), (0.004, 0.0013)], circle, at(x * 0.0208, 0.132, -0.092), Vector((x, 0, 0)), metal)
            add("rifle", disc, WORN)

    if fine:  # the slot the sling goes into, right through the butt
        add("rifle", box("slot", (-0.0218, 0.0225), (0.176, 0.186), (-0.102, -0.070), metal, 0.001), (0.02, 0.016, 0.013))

    # Bolt. The handle is on his right, which is -x.
    add("bolt", round_bar("bolt-body", [(0.0098, 0.374), (0.0098, 0.500)], circle, metal), WORN)
    sleeve = [(0.0062, 0.322), (0.0085, 0.325), (0.0085, 0.342), (0.0120, 0.346), (0.0132, 0.360), (0.0115, 0.376)]
    add("bolt", round_bar("sleeve", sleeve if level else sleeve[1::3], circle, metal), BLUED)
    if level:
        add("bolt", box("safety", (-0.0018, 0.0130), (0.348, 0.355), (0.0105, 0.0205), metal, 0.001 if fine else 0), BLUED)
    bend = [at(-0.006, BOLT, 0.001), at(-0.021, BOLT, 0.001), at(-0.031, BOLT - 0.001, -0.004), at(-0.0365, BOLT - 0.003, -0.016), at(-0.0400, BOLT - 0.005, -0.040)]
    add("bolt", kit.tube("handle", bend if level else bend[1::3], 0.0048, {0: 4, 1: 8, 2: 24}[level], metal), WORN)
    knob, turns = {0: (4, 3), 1: (10, 6), 2: (32, 20)}[level]
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.0098, location=at(-0.0412, BOLT - 0.006, -0.047), segments=knob, ring_count=turns)
    ball = bpy.context.object
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if metal:
        ball.data.materials.append(metal)
    add("bolt", ball, WORN)

    curve = [at(0, 0.352, -0.050), at(0, 0.349, -0.060), at(0, 0.350, -0.068), at(0, 0.355, -0.076)]
    add("trigger", kit.strap("trigger", curve if level else curve[::3], Vector((0, 1, 0)), 0.006, 0.0034, metal), BLUED)

    # The sling hangs on his left side, from the front band to a slot in the butt.
    count = {0: 4, 1: 10, 2: 40}[level]
    hang = []
    for k in range(count + 1):
        t = k / count
        s = 0.887 + (0.181 - 0.887) * t
        z = -0.018 + (-0.086 + 0.018) * t - 0.050 * math.sin(math.pi * t)
        edge = max(1 - min(t, 1 - t) * 14, 0)
        hang.append(at(0.0315 - 0.0085 * edge, s, z))
    add("sling", kit.strap("sling", hang, Vector((1, 0, 0)), 0.025, 0.0028, metal), LEATHER)
    return parts


BRASS, COPPER = (0.38, 0.23, 0.07), (0.27, 0.12, 0.06)


def clip(fine, metal=None):
    """Five cartridges on a strip, standing in its guide above the open bolt, ready to be pressed in.

    Documented: five 7.92 x 57 mm cartridges on a clip (https://en.wikipedia.org/wiki/Karabiner_98k).
    They are drawn 4 mm short, to fit the opening of this model. The look of the strip is an estimate.
    """
    sides = 24 if fine else 6
    parts = {"charger": [], "cartridges": []}

    def add(where, obj, color):
        if fine:
            kit.tint(obj, np.tile(color, (len(obj.data.vertices), 1)))
            obj = kit.crisp(obj)
        parts[where].append(obj)

    case = [(0.0058, 0.4165), (0.0058, 0.4180), (0.0050, 0.4190), (0.0059, 0.4200), (0.0054, 0.4590), (0.0043, 0.4640), (0.0043, 0.4710)]
    bullet = [(0.0040, 0.4700), (0.0038, 0.4800), (0.0024, 0.4880), (0.0004, 0.4925)]
    for k in range(5):
        height = 0.0140 + 0.0118 * k
        add("cartridges", round_bar("case", case if fine else [case[i] for i in (0, 4, 5, 6)], sides, metal, height), BRASS)
        add("cartridges", round_bar("bullet", bullet if fine else [bullet[0], bullet[2], bullet[3]], sides, metal, height), COPPER)
    add("charger", box("strip", (-0.0066, 0.0066), (0.4145, 0.4160), (0.0070, 0.0690), metal), WORN)
    for x in (-1, 1):  # folded round the rims
        add("charger", box("fold", tuple(sorted((x * 0.0058, x * 0.0068))), (0.4145, 0.4195), (0.0070, 0.0690), metal), WORN)
    return parts


def make(name, level, size, with_clip=False):
    """Builds, paints and saves one rifle, with bolt and trigger free to move."""
    def shapes(fine, materials):
        parts = build(2, *materials) if fine else build(level)
        return {**parts, **clip(fine, materials[1] if fine else None)} if with_clip else parts

    spots = {"charger": at(0, 0.415, 0.007), "cartridges": at(0, 0.4165, 0.014)} if with_clip else {}
    gun.make(name, shapes,
             {**spots, "bolt": at(0, BOLT, 0), "trigger": at(0, 0.352, -0.050), "sling": at(0, 0.887, -0.018)},
             size, reach=0.014 if level == 0 else 0.008)
