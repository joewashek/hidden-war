"""German 20-litre fuel can (Wehrmacht-Einheitskanister), the test prop for the pipeline.

Documented: about 18 x 14 x 6.5 in (measured by a dealer), three handles, recessed seam
around the middle, flip-top spout, pressed-in cross, panzergrau paint, and the raised
words "Kraftstoff 20 L", "Feuergefährlich" and "Wehrmacht" with a year.
https://en.wikipedia.org/wiki/Jerrycan
https://www.ima-usa.com/products/original-german-wwii-wehrmacht-20-liter-petrol-jerry-can-by-brose-u-co-of-coburg-dated-1943
Our guess, to check against photos: the exact outline, the size of the cross, the lever,
and where each word sits.
"""
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.append(os.path.dirname(__file__))
import kit

WIDTH, DEPTH = 0.35, 0.165
HALF = WIDTH / 2
EDGE = 0.016  # how far the big faces round over into the sides
# Outward corners need a radius above EDGE, or the rounded edge folds over itself.
OUTLINE = [
    (-HALF, 0, 0.03), (HALF, 0, 0.03), (HALF, 0.355, 0.03), (0.102, 0.428, 0.02),
    (0.078, 0.42, 0), (-0.088, 0.42, 0), (-0.122, 0.438, 0.03), (-HALF, 0.438, 0.028),
]
SLOPE = Vector((0.073, 0, 0.073)).normalized()  # the way the spout points
SPOUT = Vector((0.1385, 0, 0.3915))
down = Vector((SLOPE.z, 0, -SLOPE.x))  # along the slope, towards the lower edge
HINGE = SPOUT + SLOPE * 0.022 - down * 0.039


def body(name, corner_steps, edge_steps, material=None, half_only=False):
    """The can, or just its front half with the recessed seam, ending at y = 0."""
    outline = kit.rounded(OUTLINE, corner_steps)
    half = DEPTH / 2
    sections = [  # (y, inset)
        (-half + EDGE * (1 - math.cos(a)), EDGE * (1 - math.sin(a)))
        for a in (math.pi / 2 * i / edge_steps for i in range(edge_steps + 1))]
    if half_only:
        sections += [(-0.011, 0), (-0.007, 0.006), (0, 0.006)]
    else:
        sections += [(-y, amount) for y, amount in reversed(sections)]
    rings = [[Vector((p.x, y, p.y)) for p in kit.inset(outline, amount)] for y, amount in sections]
    return kit.loft(name, rings, material)


def groove(start, end):
    """A bar with sloping sides, to press a groove into the front."""
    start, end = Vector(start), Vector(end)
    along = (end - start).normalized()
    across = Vector((-along.y, along.x))
    rings = []
    for depth, half, extra in ((-0.004, 0.026, 0.0), (0.007, 0.01, 0.0)):
        ring = []
        for point, sign in ((start, -1), (end, 1)):
            for k in range(9):
                a = math.pi * (k / 8 - 0.5)
                q = point + along * (sign * math.cos(a) * (half + extra)) + across * (math.sin(a) * half * sign)
                ring.append(Vector((q.x, depth - DEPTH / 2, q.y)))
        rings.append(ring)
    return kit.loft("groove", rings)


def handles(sides, bend, material=None):
    made = []
    for y in (-0.05, 0, 0.05):
        path = [(-0.092, y, 0.414), *((-0.092 + 0.02 * (1 - math.cos(a)), y, 0.432 + 0.02 * math.sin(a))
                                       for a in (math.pi / 2 * i / bend for i in range(bend + 1)))]
        path += [(-0.012 - (x + 0.012), y, z) for x, _, z in reversed(path)]
        made.append(kit.tube("handle", path, 0.008, sides, material))
    return made


def cap(sides, detailed, material=None):
    base = SPOUT + SLOPE * 0.014
    profile = [(0.033, 0), (0.033, 0.013), (0.026, 0.018), (0.0005, 0.019)]
    if detailed:
        profile = [(0.032, 0), (0.0335, 0.002), (0.0335, 0.012), (0.031, 0.015), (0.024, 0.016), (0.022, 0.019), (0.0005, 0.02)]
    lid = kit.turned("cap", profile, sides, base, SLOPE, material)
    # The lever that clamps it shut lies across the lid, down to the lower edge.
    points = [HINGE - SLOPE * 0.002, SPOUT + SLOPE * 0.037 - down * 0.02, SPOUT + SLOPE * 0.037 + down * 0.026, SPOUT + SLOPE * 0.02 + down * 0.043]
    points = [Vector(p) for p in points]
    lever = kit.strap("lever", points, SLOPE, 0.022, 0.004, material)
    if detailed:
        lever.modifiers.new("round", "BEVEL").width = 0.0012
    lever.data.shade_flat()
    return [lid, lever]


def join(name, objects):
    kit.select(objects)
    bpy.ops.object.join()
    made = bpy.context.view_layer.objects.active
    made.name = made.data.name = name
    return made


kit.start()
paint = kit.painted_metal("paint", (0.105, 0.12, 0.128))
dark = kit.flat("inside", (0.004, 0.004, 0.004))

# Detailed version.
front = body("shell", 8, 8, paint, half_only=True)
cross = groove((-0.11, 0.115), (0.11, 0.3))
kit.combine(cross, groove((-0.11, 0.3), (0.11, 0.115)), "UNION")
kit.combine(front, cross)
details = [kit.crisp(front), kit.crisp(kit.mirrored(front, 1))]
for face, turn in ((-1, 0), (1, math.pi)):
    y = face * (DEPTH / 2 + 0.0005)
    for text, z, size in (("Kraftstoff 20 L", 0.35, 0.036), ("Feuergefährlich", 0.078, 0.032), ("Wehrmacht 1941", 0.041, 0.028)):
        details.append(kit.raised_text(text, size, 0.003, (0, y, z), (math.pi / 2, 0, turn), paint))
detailed_handles = handles(20, 8, paint)
detailed_neck = kit.turned("neck", [(0.028, -0.01), (0.028, 0.014)], 40, SPOUT, SLOPE, paint)
hole = kit.turned("hole", [(0.0235, 0.0), (0.0235, 0.0148)], 40, SPOUT, SLOPE, dark)
detailed_cap = cap(40, True, paint)


def hinge(material=None):
    # From the top of the slope up to the pin the lid turns on.
    return kit.strap("hinge", [HINGE - SLOPE * 0.026, HINGE + SLOPE * 0.002], -down, 0.03, 0.005, material)


detailed_hinge = hinge(paint)

# Simple version, for the game.
low_body = body("body", 2, 2)
low_handles = join("handles", handles(6, 2))
low_neck = kit.turned("neck", [(0.028, -0.006), (0.028, 0.0145)], 12, SPOUT, SLOPE)
low_hinge = hinge()
low_cap = join("cap", cap(12, False))

kit.bake("fuel-can", [
    (low_body, details), (low_handles, detailed_handles), (low_neck, [detailed_neck, hole]),
    (low_hinge, [detailed_hinge]), (low_cap, detailed_cap),
])

can = join("fuel-can", [low_handles, low_neck, low_hinge, low_body])
low_cap.name = low_cap.data.name = "cap"  # free now that the detailed one is gone
# The lid turns on its hinge, so its origin goes there.
bpy.context.scene.cursor.location = HINGE
kit.select([low_cap])
bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
low_cap.parent = can
bpy.context.scene.render.fps = 30
for frame, degrees in ((1, 0), (16, -125)):
    low_cap.rotation_euler.y = math.radians(degrees)
    low_cap.keyframe_insert("rotation_euler", index=1, frame=frame)
low_cap.animation_data.action.name = "open"
bpy.context.scene.frame_end = 16
bpy.context.scene.frame_set(1)
kit.finish()
