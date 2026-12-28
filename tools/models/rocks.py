"""Boulders and pieces of cliff. Made up: they copy no particular rock at Vemork."""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector, noise

sys.path.append(os.path.dirname(__file__))
import kit

kit.start()
stone = kit.tinted("stone", corner=0.12, mottle=0.5, scale=11.0)
cliff_stone = kit.tinted("cliff-stone", corner=0.5, mottle=0.5, scale=4.5, stretch=(1, 1, 2.2))
for made in (stone, cliff_stone):  # grainy down to the smallest dot
    grain = next(node for node in made.node_tree.nodes if node.type == "TEX_NOISE")
    grain.inputs["Detail"].default_value = 12
    grain.inputs["Roughness"].default_value = 0.72
    sharper = made.node_tree.nodes.new("ShaderNodeMapRange")
    sharper.inputs["From Min"].default_value, sharper.inputs["From Max"].default_value = 0.34, 0.66
    for link in list(grain.outputs["Fac"].links):
        made.node_tree.links.new(sharper.outputs[0], link.to_socket)
    made.node_tree.links.new(grain.outputs["Fac"], sharper.inputs["Value"])


def rock(name, seed, size, cuts, triangles, x, bottom=-0.12, layers=0.0, material=stone):
    """A lump with flat faces broken off it. `layers` makes ledges, as on a cliff."""
    rng = np.random.default_rng(seed)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=6, radius=1)
    detailed = bpy.context.object
    count = len(detailed.data.vertices)
    p = np.empty(count * 3, np.float32)
    detailed.data.vertices.foreach_get("co", p)
    p = p.reshape(-1, 3)
    if layers:
        p = np.sign(p) * np.abs(p) ** 0.55  # squarer
    # Broken faces: whatever sticks out beyond a plane is pushed back to it
    for _ in range(cuts):
        way = rng.normal(size=3) * ((1, 1, 0.35) if layers else (1, 1, 0.8))
        way /= np.linalg.norm(way)
        at = np.quantile(p @ way, rng.uniform(0.76, 0.93))
        p -= np.maximum(p @ way - at, 0)[:, None] * way * 0.94
    p *= size
    offset = Vector(rng.uniform(-50, 50, 3))
    scale = min(size)
    out = p / np.linalg.norm(p, axis=1)[:, None]
    big = np.array([noise.fractal(Vector(v) * (1.1 / scale) + offset, 0.9, 2.1, 5) for v in p])
    fine = np.array([noise.ridged_multi_fractal(Vector(v) * (2.6 / scale) + offset, 0.8, 2.1, 4, 1, 2) for v in p])
    p += out * (big * 0.10 + (fine - 1.2) * 0.035)[:, None] * scale
    if layers:
        ledge = p[:, 2] / layers + big * 0.5
        step = np.abs(ledge % 1 - 0.5) * 2
        p[:, :2] += out[:, :2] * (np.clip(step * 4, 0, 1)[:, None] - 1) * 0.13 * scale
    detailed.data.vertices.foreach_set("co", p.astype(np.float32).ravel())
    detailed.data.update()
    spots = np.array([noise.noise(Vector(v) * (3.5 / scale) + offset) for v in p])
    grain = np.array([noise.noise(Vector((v[0], v[1], v[2] * 4)) * (2.2 / scale) - offset) for v in p])
    color = np.array((0.150, 0.146, 0.142)) + np.outer(grain, (0.040, 0.036, 0.032))
    crack = np.clip((1.05 - fine) * 1.4, 0, 1)[:, None]
    color = color * (1 - 0.55 * crack)
    lichen = np.clip((spots - 0.22) * 7, 0, 1)[:, None] * 0.65
    color = color * (1 - lichen) + np.array((0.205, 0.215, 0.165)) * lichen
    kit.tint(detailed, np.clip(color, 0.01, 1))
    detailed.data.materials.append(material)
    detailed.data.shade_smooth()
    # Stands on its lowest part, a little sunk
    low = p[:, 2].min()
    for v in detailed.data.vertices:
        v.co.z -= low - bottom * size[2]
        v.co.x += x
    simple = detailed.copy()
    simple.data = detailed.data.copy()
    simple.data.color_attributes.remove(simple.data.color_attributes[0])
    simple.name = name
    bpy.context.scene.collection.objects.link(simple)
    kit.select([simple])
    fewer = simple.modifiers.new("fewer", "DECIMATE")
    fewer.ratio = triangles / len(simple.data.polygons)
    bpy.ops.object.modifier_apply(modifier="fewer")
    return simple, [detailed]


small = [
    rock("rock-1", 1, (0.42, 0.33, 0.26), 9, 120, 0),
    rock("rock-2", 2, (0.85, 0.70, 0.62), 11, 220, 2.2),
    rock("rock-3", 3, (1.7, 1.25, 1.15), 12, 340, 5.5),
    rock("rock-4", 6, (1.1, 1.0, 1.9), 12, 320, 9.2),
]
big = [
    rock("cliff-1", 11, (4.2, 2.2, 3.2), 13, 620, 17, layers=1.5, material=cliff_stone),
    rock("cliff-2", 14, (2.7, 2.0, 4.8), 13, 620, 25.5, layers=1.9, material=cliff_stone),
]
kit.bake("rocks", small, 512, roughness=1, reach=0.12)
kit.bake("cliffs", big, 1024, roughness=1, reach=0.40)
for simple, _ in small + big:
    middle = {"rock-1": 0, "rock-2": 2.2, "rock-3": 5.5, "rock-4": 9.2, "cliff-1": 17, "cliff-2": 25.5}[simple.name]
    for v in simple.data.vertices:
        v.co.x -= middle
    simple.location.x = middle
kit.finish()
