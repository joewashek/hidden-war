"""Shared shapes for trees, bushes and dead wood. Runs inside Blender.

Leaves and twigs are flat cards with a picture on them. The picture is taken here of twigs built needle
by needle, once bare and once under snow: the lower half of the picture is bare and the upper half is the
same twig with snow. src/lib/nature/snow.ts mixes the two, so one model serves every season.
"""
import math
import os
import random
import tempfile

import bpy
import numpy as np
from mathutils import Matrix, Vector

import kit

SNOW = (0.80, 0.84, 0.90)
UP = Vector((0, 0, 1))


# --- pictures ---

def paint(name, color, vary=0.3, scale=60):
    """A dull surface whose brightness varies a little from place to place."""
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    tree = material.node_tree
    tree.nodes.clear()
    noise = tree.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = scale
    where = tree.nodes.new("ShaderNodeNewGeometry")
    tree.links.new(where.outputs["Position"], noise.inputs["Vector"])
    strength = tree.nodes.new("ShaderNodeMath")
    strength.operation = "MULTIPLY_ADD"
    strength.inputs[1].default_value = vary * 4
    strength.inputs[2].default_value = 1 - vary * 2
    tree.links.new(noise.outputs["Fac"], strength.inputs[0])
    scaled = tree.nodes.new("ShaderNodeVectorMath")
    scaled.operation = "SCALE"
    scaled.inputs[0].default_value = color
    tree.links.new(strength.outputs[0], scaled.inputs["Scale"])
    surface = tree.nodes.new("ShaderNodeBsdfDiffuse")
    tree.links.new(scaled.outputs[0], surface.inputs["Color"])
    out = tree.nodes.new("ShaderNodeOutputMaterial")
    tree.links.new(surface.outputs[0], out.inputs[0])
    return material


class Sprig:
    """Collects the twigs, needles and snow of one picture. It lies flat, x and y from 0 to 1."""

    def __init__(self, seed):
        self.random = random.Random(seed)
        self.parts = {}  # material: (vertices, faces)
        self.snowed = []  # (place, radius) of the lumps of snow

    def add(self, material, vertices, face):
        points, faces = self.parts.setdefault(material, ([], []))
        first = len(points)
        points.extend(vertices)
        faces.append([first + i for i in face])

    def twig(self, material, start, end, thick, thin=None):
        start, end = Vector(start), Vector(end)
        across = (end - start).cross(UP).normalized()
        thin = thick if thin is None else thin
        self.add(material, [start - across * thick, end - across * thin, end + across * thin, start + across * thick], (0, 1, 2, 3))

    def needles(self, material, start, end, length, width, gap, angle=50, tuft=False):
        """Needles on both sides of a shoot, with one more at its tip."""
        start, end = Vector(start), Vector(end)
        way = (end - start)
        count = max(int(way.length / gap), 1)
        way.normalize()
        for i in range(count + 1):
            for side in (-1, 1):
                lean = math.radians(angle + self.random.uniform(-16, 16)) * side * (1 - 0.6 * (i == count))
                direction = Matrix.Rotation(lean, 3, "Z") @ way
                direction.z = self.random.uniform(-0.25, 0.5)
                root = start.lerp(end, i / count)
                tip = root + direction * length * self.random.uniform(0.75, 1.15)
                across = direction.cross(UP).normalized() * width
                self.add(material, [root - across, tip, root + across], (0, 1, 2))

    def snow(self, start, end, radius, share=1.0):
        """Lumps of snow along a shoot."""
        start, end = Vector(start), Vector(end)
        count = max(int((end - start).length / (radius * 0.8)), 1)
        for i in range(count + 1):
            if self.random.random() < share:
                jitter = Vector((self.random.uniform(-1, 1), self.random.uniform(-1, 1), 0)) * radius * 0.45
                self.snowed.append((start.lerp(end, i / count) + jitter, radius * self.random.uniform(0.6, 1.3)))

    def build(self, snow_material):
        """Makes the bare twig, and a copy half a picture higher with the snow on it."""
        for material, (points, faces) in self.parts.items():
            kit.mesh("bare", points, faces, material)
            kit.mesh("under-snow", [p + Vector((0, 0.5, 0)) for p in points], faces, material)
        if not self.snowed:
            return
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=1)
        ball = bpy.context.object
        shape = np.array([v.co for v in ball.data.vertices])
        corners = np.array([p.vertices for p in ball.data.polygons])
        bpy.data.objects.remove(ball)
        points = np.concatenate([shape * (r, r, r * 0.55) + (p.x, p.y + 0.5, p.z + r * 0.4) for p, r in self.snowed])
        faces = np.concatenate([corners + i * len(shape) for i in range(len(self.snowed))])
        kit.mesh("snow", points, faces.tolist(), snow_material)


def smear(pixels):
    """Runs the colour of the twigs out over the empty part, so their edges don't turn dark when shrunk."""
    alpha = pixels[..., 3:4]
    levels = [np.concatenate([pixels[..., :3] * alpha, alpha], -1)]
    while levels[-1].shape[0] > 1:
        a = levels[-1]
        levels.append((a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4)
    color = levels[-1][..., :3] / np.maximum(levels[-1][..., 3:], 1e-6)
    for level in reversed(levels[:-1]):
        color = color.repeat(2, 0).repeat(2, 1)
        weight = np.minimum(level[..., 3:] * 2, 1)
        color = level[..., :3] / np.maximum(level[..., 3:], 1e-6) * weight + color * (1 - weight)
    return np.concatenate([np.where(alpha > 0.9, pixels[..., :3], color), alpha], -1)


def picture(name, pixels, kind="PNG"):
    """An image from an array of rows, bottom first, with values as seen on screen."""
    high, wide = pixels.shape[:2]
    image = bpy.data.images.new(name, wide, high, alpha=kind == "PNG")
    image.alpha_mode = "CHANNEL_PACKED"
    if pixels.shape[2] == 3:
        pixels = np.concatenate([pixels, np.ones((high, wide, 1))], -1)
    image.pixels.foreach_set(np.clip(pixels, 0, 1).astype(np.float32).ravel())
    path = os.path.join(tempfile.mkdtemp(), f"{name}.{'png' if kind == 'PNG' else 'jpg'}")
    image.filepath_raw = path
    image.file_format = kind
    image.save()
    bpy.data.images.remove(image)
    image = bpy.data.images.load(path)
    image.name = name
    image.alpha_mode = "CHANNEL_PACKED"
    image.pack()
    return image


def photograph(name, sprigs, size=512):
    """Takes the picture of the sprigs from above and clears them away. Returns the finished material."""
    scene = bpy.context.scene
    snow = paint("snow", SNOW, 0.03, 20)
    for sprig in sprigs:
        sprig.build(snow)
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    scene.collection.objects.link(camera)
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = 1
    camera.location = (0.5, 0.5, 5)
    scene.camera = camera
    scene.render.resolution_x = scene.render.resolution_y = size * 2
    scene.render.film_transparent = True
    scene.view_settings.view_transform = "Standard"
    scene.cycles.samples = 12
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.filepath = os.path.join(tempfile.mkdtemp(), "picture.png")
    bpy.ops.render.render(write_still=True)
    taken = bpy.data.images.load(scene.render.filepath)
    pixels = np.empty(size * size * 16, np.float32)
    taken.pixels.foreach_get(pixels)
    pixels = pixels.reshape(size * 2, size * 2, 4)
    weighted = np.concatenate([pixels[..., :3] * pixels[..., 3:], pixels[..., 3:]], -1)
    small = weighted.reshape(size, 2, size, 2, 4).mean((1, 3))
    small[..., :3] /= np.maximum(small[..., 3:], 1e-6)
    for obj in list(scene.objects):
        bpy.data.objects.remove(obj)
    kit.note(f"picture of {name}")
    return material(name, picture(name, smear(small)), cut_out=True)


def material(name, image, cut_out=False):
    made = bpy.data.materials.new(name)
    made.use_nodes = True
    made.use_backface_culling = not cut_out
    nodes, links = made.node_tree.nodes, made.node_tree.links
    surface = nodes["Principled BSDF"]
    surface.inputs["Roughness"].default_value = 1
    texture = nodes.new("ShaderNodeTexImage")
    texture.image = image
    links.new(texture.outputs["Color"], surface.inputs["Base Color"])
    if cut_out:
        links.new(texture.outputs["Alpha"], surface.inputs["Alpha"])
    return made


# --- bark ---

def noise(wide, high, across, up, seed, layers=4):
    """Smooth noise, 0 to 1, that joins up at the left and right."""
    total = np.zeros((high, wide))
    weight = 0
    for layer in range(layers):
        cells = (up * 2 ** layer + 1, across * 2 ** layer)
        grid = np.random.default_rng(seed + layer).random(cells)
        x = np.arange(wide) / wide * cells[1]
        y = np.arange(high) / high * (cells[0] - 1)
        x0, y0 = x.astype(int), y.astype(int)
        fx, fy = (f * f * (3 - 2 * f) for f in (x - x0, y - y0))
        x1 = (x0 + 1) % cells[1]
        low = grid[y0][:, x0] * (1 - fx) + grid[y0][:, x1] * fx
        top = grid[y0 + 1][:, x0] * (1 - fx) + grid[y0 + 1][:, x1] * fx
        total += (low * (1 - fy[:, None]) + top * fy[:, None]) / 2 ** layer
        weight += 1 / 2 ** layer
    return total / weight


def between(low, high, x):
    t = np.clip((x - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def mixed(a, b, t):
    return np.asarray(a) * (1 - t[..., None]) + np.asarray(b) * t[..., None]


def bark(kind, wide=256, high=1024):
    """The bark of a whole trunk from its foot to its tip. Thin branches use its top end."""
    up = np.linspace(0, 1, high)[:, None] * np.ones((1, wide))
    rough = noise(wide, high, 24, 90, 5, 3)
    spots = noise(wide, high, 4, 12, 9)
    if kind == "birch":
        # Black and cracked at the foot, white with dark lines across it, brown twigs
        lines = between(0.60, 0.72, noise(wide, high, 5, 260, 2, 2)) * 0.7
        color = mixed((0.80, 0.78, 0.75), (0.66, 0.62, 0.58), between(0.35, 0.75, spots))
        color = mixed(color, (0.25, 0.22, 0.20), lines)
        cracks = between(0.42, 0.56, noise(wide, high, 9, 50, 3)) * (1 - between(0.03, 0.22, up))
        color = mixed(color, (0.17, 0.155, 0.15), cracks)
        color = mixed(color, (0.36, 0.25, 0.21), between(0.72, 0.86, up))
    else:
        ridges = 1 - np.abs(noise(wide, high, 11, 60, 1, 3) * 2 - 1)
        cracks = between(0.80, 0.95, ridges)
        if kind == "pine":
            # Grey-brown plates below, thin orange bark above
            high_up = between(0.30, 0.55, up + (spots - 0.5) * 0.25)
            plates = mixed((0.44, 0.375, 0.33), (0.62, 0.43, 0.31), high_up)
            deep = mixed((0.21, 0.165, 0.145), (0.40, 0.26, 0.185), high_up)
        else:
            plates = mixed((0.40, 0.345, 0.31), (0.44, 0.36, 0.30), spots)
            deep = np.asarray((0.22, 0.185, 0.165)) * np.ones((high, wide, 1))
        color = plates * (1 - cracks[..., None]) + deep * cracks[..., None]
        lichen = between(0.60, 0.72, noise(wide, high, 7, 34, 21)) * 0.45 * (1 - up)
        color = mixed(color, (0.50, 0.53, 0.47), lichen)
    color = color * (0.78 + 0.44 * rough[..., None])
    return material(f"{kind}-bark", picture(f"{kind}-bark", color, "JPEG"))


# --- the plant itself ---

class Plant:
    """Builds one object out of tapering tubes and picture cards."""

    def __init__(self, seed):
        self.random = random.Random(seed)
        self.points, self.normals, self.places, self.faces, self.kinds = [], [], [], [], []

    def _grid(self, rows, kind, closed=False):
        """Rows of (point, normal, uv), skinned."""
        first, wide = len(self.points), len(rows[0])
        for row in rows:
            for point, normal, place in row:
                self.points.append(point)
                self.normals.append(normal)
                self.places.append(place)
        for r in range(len(rows) - 1):
            for i in range(wide - 1):
                a = first + r * wide + i
                self.faces.append((a, a + 1, a + wide + 1, a + wide))
                self.kinds.append(kind)

    def limb(self, path, radii, sides=5, part=(0.88, 0.97), kind=0):
        """A trunk or branch. `part` is the stretch of the bark picture it shows."""
        path = [Vector(p) for p in path]
        rows, side = [], None
        for i, point in enumerate(path):
            along = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
            side = along.orthogonal().normalized() if side is None else (side - along * side.dot(along)).normalized()
            up = along.cross(side)
            v = part[0] + (part[1] - part[0]) * i / (len(path) - 1)
            row = []
            for k in range(sides + 1):
                a = 2 * math.pi * k / sides
                out = side * math.cos(a) + up * math.sin(a)
                row.append((point + out * radii[i], out, (k / sides, v)))
            rows.append(row)
        self._grid(rows, kind)

    def card(self, path, side, widths, rect, middle, fold=0.0, kind=1):
        """A picture along a path. `rect` is (u0, v0, u1, v1), with u along the path. `fold` lowers its two
        edges like a roof. It is lit as part of a round crown with its centre at `middle`."""
        path = [Vector(p) for p in path]
        u0, v0, u1, v1 = rect
        rows = []
        for i, point in enumerate(path):
            row = []
            t = i / (len(path) - 1)
            for across in ((-1, 0, 1) if fold else (-1, 1)):
                place = point + Vector(side) * (across * widths[i] / 2) - UP * (abs(across) * fold * widths[i])
                normal = ((place - Vector(middle)).normalized() + UP * 0.35).normalized()
                row.append((place, normal, (u0 + (u1 - u0) * t, v0 + (v1 - v0) * (across + 1) / 2)))
            rows.append(row)
        self._grid(rows, kind)

    def build(self, name, materials, x=0.0):
        """Plants stand beside each other in the file. The game puts each at its own foot."""
        obj = kit.mesh(name, self.points, self.faces)
        assert len(obj.data.polygons) == len(self.faces), name
        for made in materials:
            obj.data.materials.append(made)
        obj.data.polygons.foreach_set("material_index", self.kinds)
        layer = obj.data.uv_layers.new(name="UVMap")
        for loop in obj.data.loops:
            layer.data[loop.index].uv = self.places[loop.vertex_index]
        obj.data.normals_split_custom_set_from_vertices(self.normals)
        obj["smooth"] = True
        obj.location.x = x
        return obj
