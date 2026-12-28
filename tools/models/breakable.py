"""Helpers for things that can be blown up. Each file holds "intact", "broken" (what stays behind)
and "piece-1", "piece-2" and so on (what flies off), all in the place they have in the whole.
src/lib/damage/Breakable.ts swaps them. Parts of glass are called the same with "-glass" added.
"""
import math

import bpy
from mathutils import Vector

import kit

APART = 4.0  # metres between the parts while they are painted, or they would shade each other


def jag(k, size, seed=0):
    """A torn edge: a different height for each point along it."""
    return size * (math.sin(k * 2.39 + seed) + 0.6 * math.sin(k * 5.13 + seed * 2.1)) / 1.6


def glass():
    material = bpy.data.materials.new("glass")
    material.use_nodes = True
    surface = material.node_tree.nodes["Principled BSDF"]
    surface.inputs["Base Color"].default_value = (0.16, 0.2, 0.22, 1)
    surface.inputs["Roughness"].default_value = 0.15
    surface.inputs["Alpha"].default_value = 0.38
    material.surface_render_method = "BLENDED"
    return material


def join(name, objects):
    kit.select(objects)
    bpy.ops.object.join()
    made = bpy.context.view_layer.objects.active
    made.name = made.data.name = name
    return made


def make(name, build, panes=None, size=512, look=("metal", 0.012, 0.2, 60.0, (1, 1, 1))):
    """`build(fine, add)` calls add(part, object, colour) for everything solid. `panes()` returns
    outlines of flat glass by part, as lists of lists of points."""
    kit.start()
    paint = kit.tinted(*look[:4], stretch=look[4])
    versions = []
    for fine in (True, False):
        parts = {}

        def add(part, obj, color):
            if fine:
                kit.tint(obj, [color] * len(obj.data.vertices))
                obj.data.materials.clear()
                obj.data.materials.append(paint)
                obj = kit.crisp(obj)
            parts.setdefault(part, []).append(obj)

        build(fine, add)
        versions.append(parts)
    high, low = versions
    solid = {part: join(part, objects) for part, objects in low.items()}
    for i, part in enumerate(solid):
        for obj in (solid[part], *high[part]):
            obj.location.x += APART * i
    bpy.context.view_layer.update()
    kit.bake(name, [(solid[part], high[part]) for part in solid], size=size, reach=0.012)
    for obj in solid.values():
        obj.location = (0, 0, 0)

    made = dict(solid)
    if panes:
        material = glass()
        for part, outlines in panes().items():
            points, faces = [], []
            for outline in outlines:
                faces.append(tuple(range(len(points), len(points) + len(outline))))
                points += [Vector(p) for p in outline]
            called = part if part.startswith("piece") else f"{part}-glass"
            obj = kit.mesh(called, points, faces, material)
            material.use_backface_culling = False
            obj["smooth"] = True
            made[called] = obj
            if called != part:
                obj.parent = made[part]
    # Pieces tumble around their own middle
    for part, obj in made.items():
        if part.startswith("piece"):
            kit.select([obj])
            bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY", center="BOUNDS")
    kit.finish()
