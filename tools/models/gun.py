"""Helpers shared by the weapons and hand tools.

Each one is described by points (sideways, distance from its back end, height above the middle
of the barrel), in metres. It ends up with its origin in the right hand, the muzzle pointing
forwards (-Y), and his right-hand side at -x.
"""
import math

import bpy
import numpy as np
from mathutils import Vector

import kit

WOOD, BLUED, WORN = (0.17, 0.075, 0.032), (0.05, 0.054, 0.062), (0.25, 0.245, 0.235)
DARK = (0.006, 0.006, 0.006)


class Gun:
    """Collects the parts of one version. Level 1 is for the game, 2 is painted onto it."""

    def __init__(self, level, grip, materials, parts):
        self.fine, self.grip = level == 2, grip
        self.wood, self.metal = materials if self.fine else (None, None)
        self.sides = 40 if self.fine else 12
        self.parts = {name: [] for name in parts}

    def at(self, x, s, z):
        return Vector((x, self.grip[0] - s, z - self.grip[1]))

    def add(self, part, obj, color):
        """`color` is one colour, or one for each point."""
        if self.fine:
            kit.tint(obj, np.broadcast_to(color, (len(obj.data.vertices), 3)))
            obj = kit.crisp(obj)
        self.parts[part].append(obj)
        return obj

    def box(self, part, x, s, z, color, bevel=0.0):
        """A block between two values on each axis."""
        corners = [(a, b) for a, b in ((x[0], z[0]), (x[1], z[0]), (x[1], z[1]), (x[0], z[1]))]
        made = kit.loft("box", [[self.at(a, d, b) for a, b in corners] for d in s], self.metal)
        if bevel and self.fine:
            made.modifiers.new("round", "BEVEL").width = bevel
        return self.add(part, made, color)

    def bar(self, part, profile, color, height=0.0, sides=None):
        """(radius, distance) points turned around the barrel's line, or a line `height` above it."""
        sides = sides if sides and not self.fine else self.sides
        turns = [2 * math.pi * k / sides for k in range(sides)]
        rings = [[self.at(r * math.cos(a), s, height + r * math.sin(a)) for a in turns] for r, s in profile]
        return self.add(part, kit.loft("bar", rings, self.metal), color)

    def pin(self, part, side, s, z, start, profile, color, sides=8):
        """(radius, height) points turned around a line out of the side: 1 is his left, -1 his right."""
        made = kit.turned("pin", profile, 24 if self.fine else sides, self.at(side * start, s, z), Vector((side, 0, 0)), self.metal)
        return self.add(part, made, color)

    def plate(self, part, corners, half, edge, color, x=0.0, wood=False):
        """A flat part from its outline, as (distance, height, corner radius), with rounded edges."""
        area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(corners, corners[1:] + corners[:1]))
        corners = corners if area > 0 else corners[::-1]
        spots = [Vector(c[:2]) for c in corners]
        outwards = [(p - spots[i - 1]).cross(spots[(i + 1) % len(spots)] - p) > 0 for i, p in enumerate(spots)]

        def outline(amount):
            # Shrinks the corners before rounding them. The other way round, small corners fold over.
            radii = [c[2] and max(c[2] - amount if out else c[2] + amount, 0.00005) for c, out in zip(corners, outwards)]
            return kit.rounded([(p.x, p.y, radius) for p, radius in zip(kit.inset(spots, amount), radii)], 8 if self.fine else 2)

        steps = 5 if self.fine else 1
        rings = [(-half + edge * (1 - math.cos(a)), edge * (1 - math.sin(a))) for a in (math.pi / 2 * i / steps for i in range(steps + 1))]
        rings += [(-side, amount) for side, amount in reversed(rings)]
        made = kit.loft("plate", [[self.at(x + side, p.x, p.y) for p in outline(amount)] for side, amount in rings],
                        self.wood if wood else self.metal)
        return self.add(part, made, color)

    def band(self, part, points, width, thickness, color):
        """A flat strip bent along (distance, height) points, such as a trigger guard."""
        path = [Vector(p) for p in points]
        rings = []
        for i, p in enumerate(path):
            along = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
            out = Vector((along.y, -along.x)) * (thickness / 2)
            rings.append([self.at(x * width / 2, p.x + out.x * k, p.y + out.y * k) for x, k in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
        return self.add(part, kit.loft("band", rings, self.metal), color)

    def body(self, part, stations, color, square=2.7, steps=60, wood=True, dent=None):
        """A rounded length from (distance, top, bottom, width) stations. `dent(s)` cuts grooves in its sides."""
        data = np.array(stations, float)
        at_ = np.linspace(data[0, 0], data[-1, 0], steps) if self.fine else data[:, 0]
        rings = []
        for s in at_:
            top, bottom, width = (np.interp(s, data[:, 0], data[:, i]) for i in (1, 2, 3))
            depth = dent(s) if dent and self.fine else 0
            ring = []
            for k in range(self.sides):
                a = 2 * math.pi * (k + 0.5) / self.sides
                c, v = math.cos(a), math.sin(a)
                x = width / 2 * math.copysign(abs(c) ** (2 / square), c)
                z = (top + bottom) / 2 + (top - bottom) / 2 * math.copysign(abs(v) ** (2 / square), v)
                x -= math.copysign(depth * math.exp(-((z - (top + bottom) / 2) / 0.005) ** 2), x)
                ring.append(self.at(x, s, z))
            rings.append(ring)
        return self.add(part, kit.loft("body", rings, self.wood if wood else self.metal), color)


def join(name, objects):
    kit.select(objects)
    bpy.ops.object.join()
    made = bpy.context.view_layer.objects.active
    made.name = made.data.name = name
    return made


def make(name, build, pivots, size=512, reach=0.008, sharp=65):
    """Builds, paints and saves one weapon.

    `build(detailed, materials)` gives lists of objects by part. The first part is the weapon itself.
    `pivots` says where each of the others turns or slides from. Edges steeper than `sharp`
    degrees stay hard.
    """
    kit.start()
    materials = kit.tinted("wood", 0.012, 0.42, 420.0, stretch=(1, 0.03, 1)), kit.tinted("metal", 0.008, 0.16, 90.0)
    high, low = build(True, materials), build(False, materials)
    pieces = {part: join(part, objects) for part, objects in low.items()}
    # Before painting, because the paint is projected along these normals. Too many sharp
    # edges give curved parts creases.
    for obj in pieces.values():
        # Blender's own shapes bring a texture layout, which would leave the rest of the part without one
        while obj.data.uv_layers:
            obj.data.uv_layers.remove(obj.data.uv_layers[0])
        obj.data.shade_smooth()
        kit.crisp(obj, sharp)
        kit.select([obj])
        bpy.ops.object.modifier_apply(modifier="normals")
        obj["smooth"] = True
    kit.bake(name, [(pieces[part], high[part]) for part in pieces], size=size, roughness=0.55, reach=reach)
    body = next(iter(pieces.values()))
    body.name = body.data.name = name
    for part, spot in pivots.items():
        obj = pieces[part]
        obj.name = obj.data.name = part
        bpy.context.scene.cursor.location = spot
        kit.select([obj])
        bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
        obj.parent = body
    kit.finish()
