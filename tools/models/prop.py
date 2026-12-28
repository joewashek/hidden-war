"""Helpers for props painted with the photos in art/textures/. `add(part, object, tint, surface)` puts something
into the simple and the detailed version, and the photo is baked into the prop's one texture.
"""
import os

import bpy
from mathutils import Vector

import breakable
import kit

PHOTOS = os.path.join(os.path.dirname(__file__), '../../art/textures')
# photo, metres it covers, how strongly it shows, and which way its grain runs
SURFACES = {
    'painted': ('green_metal_rust_diff_1k.jpg', 1.0, 1.0, 'z'),
    'rusty': ('rusty_metal_04_diff_1k.jpg', 1.4, 0.8, 'z'),
    'iron': ('rusty_metal_04_diff_1k.jpg', 0.7, 0.35, 'z'),
    'wood': ('rough_wood_diff_1k.jpg', 0.6, 0.9, 'z'),
    'wood-x': ('rough_wood_diff_1k.jpg', 0.6, 0.9, 'x'),
    'board': ('weathered_planks_diff_1k.jpg', 1.2, 0.8, 'z'),
    'board-x': ('weathered_planks_diff_1k.jpg', 1.2, 0.8, 'x'),
    'concrete': ('dirty_concrete_diff_1k.jpg', 1.0, 0.8, 'z'),
    'plain': (None, 1, 0, 'z'),
}


def surface(name, corner):
    photo, size, strength, grain = SURFACES[name]
    material = kit.tinted(name, corner, 0.14, 40.0)
    if not photo:
        return material
    tree = material.node_tree
    glow = next(node for node in tree.nodes if node.type == 'EMISSION')
    painted = glow.inputs[0].links[0].from_socket
    image = bpy.data.images.load(os.path.abspath(os.path.join(PHOTOS, photo)), check_existing=True)
    pixels = image.pixels[:]
    import numpy as np
    data = np.array(pixels, np.float32).reshape(-1, 4)[:, :3]
    mean = (np.where(data > 0.04045, ((data + 0.055) / 1.055) ** 2.4, data / 12.92)).mean(0)

    def node(kind, **settings):
        made = tree.nodes.new(kind)
        for key, value in settings.items():
            setattr(made, key, value)
        return made

    where = node('ShaderNodeNewGeometry').outputs['Position']
    scaled = node('ShaderNodeVectorMath', operation='SCALE')
    scaled.inputs['Scale'].default_value = 1 / size
    tree.links.new(where, scaled.inputs[0])
    place = scaled.outputs[0]
    if grain == 'x':
        parts = node('ShaderNodeSeparateXYZ')
        tree.links.new(place, parts.inputs[0])
        across = node('ShaderNodeMath', operation='ADD')
        tree.links.new(parts.outputs[1], across.inputs[0])
        tree.links.new(parts.outputs[2], across.inputs[1])
        turned = node('ShaderNodeCombineXYZ')
        for i, socket in enumerate((across.outputs[0], parts.outputs[0], parts.outputs[0])):
            tree.links.new(socket, turned.inputs[i])
        place = turned.outputs[0]
    photo_node = node('ShaderNodeTexImage', image=image, projection='BOX', projection_blend=0.15)
    tree.links.new(place, photo_node.inputs[0])
    even = node('ShaderNodeVectorMath', operation='DIVIDE')  # around 1, so that the tint sets the colour
    tree.links.new(photo_node.outputs[0], even.inputs[0])
    even.inputs[1].default_value = mean
    softer = node('ShaderNodeMix', data_type='VECTOR')
    softer.inputs['Factor'].default_value = strength
    softer.inputs[4].default_value = (1, 1, 1)
    tree.links.new(even.outputs[0], softer.inputs[5])
    both = node('ShaderNodeVectorMath', operation='MULTIPLY')
    tree.links.new(painted, both.inputs[0])
    tree.links.new(softer.outputs[1], both.inputs[1])
    tree.links.new(both.outputs[0], glow.inputs[0])
    return material


def box(x, y, z):
    """A block between two values on each axis."""
    corners = ((x[0], y[0]), (x[1], y[0]), (x[1], y[1]), (x[0], y[1]))
    return kit.loft('box', [[Vector((a, b, c)) for a, b in corners] for c in z])


def round_(profile, sides, base=(0, 0, 0), axis=(0, 0, 1)):
    """(radius, distance) points turned around an axis."""
    return kit.turned('round', profile, sides, Vector(base), Vector(axis))


def make(name, build, pivots=None, size=512, corner=0.03, reach=0.012, loose=False, look=None):
    """`build(fine, add)`. The first part is the prop itself, the others are its children, with their origin at
    their place in `pivots`. With `loose` they are separate things that lie side by side in the file."""
    kit.start()
    paints = {}
    versions = []
    for fine in (True, False):
        parts = {}

        def add(part, obj, tint, kind='plain', bevel=0.004):
            if fine:
                kit.tint(obj, [tint] * len(obj.data.vertices))
                if kind not in paints:
                    paints[kind] = surface(kind, corner)
                obj.data.materials.clear()
                obj.data.materials.append(paints[kind])
                if bevel:
                    changed = obj.modifiers.new('round', 'BEVEL')
                    changed.width, changed.segments, changed.limit_method = bevel, 2, 'ANGLE'
                obj = kit.crisp(obj)
            parts.setdefault(part, []).append(obj)

        build(fine, add)
        versions.append(parts)
    high, low = versions
    solid = {part: breakable.join(part, objects) for part, objects in low.items()}
    for i, part in enumerate(solid):
        for obj in (solid[part], *high[part]):
            obj.location.x += breakable.APART * i
    bpy.context.view_layer.update()
    kit.bake(name, [(solid[part], high[part]) for part in solid], size=size, reach=reach)
    root = next(iter(solid.values()))
    for part, obj in solid.items():
        obj.location = (0, 0, 0)
        if pivots and part in pivots:
            bpy.context.scene.cursor.location = pivots[part]
            kit.select([obj])
            bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
        if obj is not root and not loose:
            obj.parent = root
    if not loose:
        root.name = root.data.name = name
    kit.finish()
