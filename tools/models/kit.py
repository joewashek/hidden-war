"""Shared helpers for the model scripts. Runs inside Blender.

The method: build a detailed version and a simple one of each part, then paint the
detail of the first onto the texture of the second ("baking"). Shading that doesn't
depend on the lamps is painted in too, as games of the early 2000s did.
"""
import math
import sys
import time

import bpy
from mathutils import Vector

GLB, BLEND = sys.argv[sys.argv.index("--") + 1:][:2]


began = time.time()


def note(stage):
    """Reports how long the build has taken so far."""
    print(f"model: {stage} after {time.time() - began:.0f} s", flush=True)


def start(samples=6):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.seed = 1
    scene.world = bpy.data.worlds.new("world")


# --- shapes ---

def rounded(corners, steps):
    """Outline of (x, z) points from (x, z, radius) corners, anticlockwise."""
    points = []
    for i, (x, z, radius) in enumerate(corners):
        here = Vector((x, z))
        before = (Vector(corners[i - 1][:2]) - here).normalized()
        after = (Vector(corners[(i + 1) % len(corners)][:2]) - here).normalized()
        half = before.angle(after) / 2
        if radius == 0 or half > math.radians(89):
            points.append(here)
            continue
        reach = radius / math.tan(half)
        centre = here + (before + after).normalized() * (radius / math.sin(half))
        a = here + before * reach - centre
        b = here + after * reach - centre
        turn = a.angle_signed(b)  # clockwise positive in mathutils
        for step in range(steps + 1):
            angle = -turn * step / steps
            points.append(centre + Vector((
                a.x * math.cos(angle) - a.y * math.sin(angle), a.x * math.sin(angle) + a.y * math.cos(angle))))
    return points


def inset(points, amount):
    """Moves an anticlockwise outline inwards."""
    result = []
    for i, point in enumerate(points):
        d1 = (point - points[i - 1]).normalized()
        d2 = (points[(i + 1) % len(points)] - point).normalized()
        n1, n2 = Vector((-d1.y, d1.x)), Vector((-d2.y, d2.x))
        normal = (n1 + n2).normalized()
        result.append(point + normal * (amount / max(normal.dot(n1), 0.5)))
    return result


def mesh(name, vertices, faces, material=None):
    data = bpy.data.meshes.new(name)
    data.from_pydata([tuple(v) for v in vertices], [], faces)
    data.validate()
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    if material:
        data.materials.append(material)
    data.shade_smooth()
    return obj


def loft(name, rings, material=None, caps=True):
    """Skins equal-length closed rings of points. Fixes the facing afterwards."""
    count = len(rings[0])
    vertices = [point for ring in rings for point in ring]
    faces = []
    for r in range(len(rings) - 1):
        for i in range(count):
            j = (i + 1) % count
            faces.append((r * count + i, r * count + j, (r + 1) * count + j, (r + 1) * count + i))
    if caps:
        faces.append(tuple(reversed(range(count))))
        faces.append(tuple((len(rings) - 1) * count + i for i in range(count)))
    return face_out(mesh(name, vertices, faces, material))


def face_out(obj):
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    return obj


def crisp(obj, angle=30):
    """Sharp where faces meet at a steep angle, smooth elsewhere, and flat faces stay flat."""
    obj.data.set_sharp_from_angle(angle=math.radians(angle))
    modifier = obj.modifiers.new("normals", "WEIGHTED_NORMAL")
    modifier.weight = 100
    modifier.keep_sharp = True
    return obj


def mirrored(obj, axis):
    """A copy reflected across x, y or z = 0 (axis 0, 1 or 2)."""
    copy = obj.copy()
    copy.data = obj.data.copy()
    bpy.context.scene.collection.objects.link(copy)
    for vertex in copy.data.vertices:
        vertex.co[axis] *= -1
    copy.data.flip_normals()
    return copy


def strap(name, points, up, width, thickness, material=None):
    """A flat metal strip along a list of points."""
    along = (Vector(points[-1]) - Vector(points[0])).normalized()
    up = Vector(up).normalized()
    side = along.cross(up).normalized() * (width / 2)
    made = loft(name, [[Vector(p) + side * s + up * h for s, h in ((-1, 0), (1, 0), (1, thickness), (-1, thickness))]
                       for p in points], material)
    made.data.shade_flat()
    return made


def tube(name, path, radius, sides, material=None):
    """A round bar along a list of points."""
    path = [Vector(p) for p in path]
    rings = []
    side = None
    for i, point in enumerate(path):
        along = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        side = along.orthogonal().normalized() if side is None else (side - along * side.dot(along)).normalized()
        up = along.cross(side)
        rings.append([point + (side * math.cos(a) + up * math.sin(a)) * radius
                      for a in (2 * math.pi * k / sides for k in range(sides))])
    return loft(name, rings, material)


def turned(name, profile, sides, base, axis, material=None):
    """Turns (radius, height) points around `axis`, starting at `base`."""
    axis = Vector(axis).normalized()
    side = axis.orthogonal().normalized()
    up = axis.cross(side)
    rings = [[Vector(base) + axis * h + (side * math.cos(a) + up * math.sin(a)) * r
              for a in (2 * math.pi * k / sides for k in range(sides))] for r, h in profile]
    return loft(name, rings, material)


def raised_text(text, size, height, location, rotation, material=None):
    curve = bpy.data.curves.new("text", "FONT")
    curve.body = text
    curve.size = size
    curve.align_x = "CENTER"
    curve.align_y = "CENTER"
    curve.extrude = height * 0.5
    curve.bevel_depth = height * 0.5
    curve.bevel_resolution = 1
    curve.offset = size * 0.012
    obj = bpy.data.objects.new("text", curve)
    bpy.context.scene.collection.objects.link(obj)
    obj.location, obj.rotation_euler = location, rotation
    select([obj])
    bpy.ops.object.convert(target="MESH")
    if material:
        obj.data.materials.clear()
        obj.data.materials.append(material)
    return obj


def combine(obj, other, operation="DIFFERENCE"):
    """Cuts `other` out of `obj`, or merges it in with "UNION". Removes `other`.

    Merge cutters that cross before cutting: cutting one after another is very slow.
    """
    modifier = obj.modifiers.new("combine", "BOOLEAN")
    modifier.object = other
    modifier.operation = operation
    modifier.solver = "EXACT"
    select([obj])
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    bpy.data.objects.remove(other)


def select(objects):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[-1]


def flat_cut(bm, point, normal, region=None):
    """Removes everything on the side `normal` points to, or only where `region(co)` holds."""
    import bmesh
    verts = [v for v in bm.verts if region is None or region(v.co)]
    chosen = set(verts)
    edges = [e for e in bm.edges if region is None or chosen.issuperset(e.verts)]
    faces = [f for f in bm.faces if region is None or chosen.issuperset(f.verts)]
    bmesh.ops.bisect_plane(bm, geom=[*verts, *edges, *faces], dist=1e-6,
                           plane_co=point, plane_no=normal, clear_outer=True)


def keep_largest(bm):
    """Removes stray bits that aren't connected to the main piece."""
    import bmesh
    left, pieces = set(bm.verts), []
    while left:
        piece, edge = set(), [left.pop()]
        while edge:
            vertex = edge.pop()
            piece.add(vertex)
            for other in (e.other_vert(vertex) for e in vertex.link_edges):
                if other in left:
                    left.remove(other)
                    edge.append(other)
        pieces.append(piece)
    pieces.sort(key=len)
    bmesh.ops.delete(bm, geom=[v for piece in pieces[:-1] for v in piece], context="VERTS")


def simplify(name, detailed, triangles, remove=None, cuts=(), drop=None, halves=False):
    """A game-sized copy of a sculpted mesh.

    `remove` gives each point (metres) a weight: higher loses more triangles. `cuts` are
    (point, normal, optional region) planes to cut along, `drop` picks points to delete. With `halves`
    one side is simplified and mirrored, so both sides match exactly.
    """
    import bmesh
    import numpy as np
    obj = detailed.copy()
    obj.data = detailed.data.copy()
    obj.name = obj.data.name = name
    obj.data.materials.clear()
    bpy.context.scene.collection.objects.link(obj)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    for cut in (*cuts, *([((0, 0, 0), (-1, 0, 0))] if halves else [])):
        flat_cut(bm, *cut)
    if drop:
        where = np.array([v.co for v in bm.verts])
        gone = drop(where)
        bm.verts.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.flatnonzero(gone)], context="VERTS")
    keep_largest(bm)  # sculpting can leave specks inside the shape
    bmesh.ops.triangulate(bm, faces=bm.faces)
    count = len(bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    modifier = obj.modifiers.new("simplify", "DECIMATE")
    modifier.ratio = triangles / (2 if halves else 1) / count
    if remove:
        group = obj.vertex_groups.new(name="remove")
        weights = np.round(remove(vertices(obj)), 2)
        for weight in np.unique(weights):
            group.add(np.flatnonzero(weights == weight).tolist(), float(weight), "REPLACE")
        modifier.vertex_group = "remove"
        modifier.vertex_group_factor = 1.0
    select([obj])
    bpy.ops.object.modifier_apply(modifier="simplify")
    obj.vertex_groups.clear()
    if halves:
        for vertex in obj.data.vertices:
            if vertex.co.x < 0.0008:
                vertex.co.x = 0
        select([mirrored(obj, 0), obj])
        bpy.ops.object.join()
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bmesh.ops.remove_doubles(bm, verts=[v for v in bm.verts if v.co.x == 0], dist=1e-5)
        bm.to_mesh(obj.data)
        bm.free()
    obj.data.shade_smooth()
    return obj


def vertices(obj):
    import numpy as np
    flat_list = np.empty(len(obj.data.vertices) * 3, np.float32)
    obj.data.vertices.foreach_get("co", flat_list)
    return flat_list.reshape(-1, 3)


# --- skeleton ---

def skeleton(name, bones):
    """Bones from {name: (parent, start, end)}, in metres."""
    data = bpy.data.armatures.new(name)
    rig = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(rig)
    select([rig])
    bpy.ops.object.mode_set(mode="EDIT")
    for bone, (parent, start, end) in bones.items():
        made = data.edit_bones.new(bone)
        made.head, made.tail = start, end
        if parent:
            made.parent = data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    for pose in rig.pose.bones:
        pose.rotation_mode = "QUATERNION"
    return rig


def weigh(obj, weights):
    """Ties each vertex to bones, from {bone: weight per vertex}. At most four each."""
    import numpy as np
    names = list(weights)
    table = np.stack([np.broadcast_to(weights[name], len(obj.data.vertices)) for name in names], 1).astype(float)
    if len(names) > 4:
        table[table < np.sort(table, axis=1)[:, -4][:, None]] = 0
    table /= table.sum(1, keepdims=True)
    for column, name in enumerate(names):
        rows = np.flatnonzero(table[:, column] > 0.004)
        if len(rows):
            group = obj.vertex_groups.new(name=name)
            for row in rows:
                group.add([int(row)], table[row, column], "REPLACE")


def wear(rig, obj):
    obj.parent = rig
    obj.modifiers.new("skeleton", "ARMATURE").object = rig


def turn(rig, bone, x=0, y=0, z=0):
    """Turns a bone from its rest pose, in degrees around Blender's own axes: y first, then x, then z."""
    from mathutils import Euler
    return set_turn(rig, bone, Euler((math.radians(x), math.radians(y), math.radians(z)), "YXZ").to_matrix())


def set_turn(rig, bone, world):
    pose = rig.pose.bones[bone]
    rest = pose.bone.matrix_local.to_3x3()
    pose.rotation_quaternion = (rest.inverted() @ world @ rest).to_quaternion()
    return pose


def shape_key(obj, name, points):
    """Adds a shape the game can blend towards. `points` are the moved vertices."""
    import numpy as np
    if not obj.data.shape_keys:
        obj.shape_key_add(name="base")
    key = obj.shape_key_add(name=name, from_mix=False)
    key.slider_min = -1
    key.data.foreach_set("co", np.asarray(points, np.float32).ravel())
    return key


# --- surfaces ---

def painted_metal(name, paint, bare=(0.16, 0.155, 0.15), rust=(0.1, 0.052, 0.03), dirt=(0.09, 0.075, 0.055),
                  wear=0.5, dirt_height=0.15):
    """Old paint over steel: worn where it stands proud, rust, grime in corners. Colours are linear.

    It gives off its colour as light, so baking it records the colour and nothing else.
    """
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    nodes.clear()

    def node(kind, inputs=None, **settings):
        made = nodes.new(kind)
        for key, value in settings.items():
            setattr(made, key, value)
        for key, value in (inputs or {}).items():
            if hasattr(value, "is_output"):
                links.new(value, made.inputs[key])
            else:
                made.inputs[key].default_value = value
        return made

    def math_(operation, a, b=0.0, c=0.0):
        return node("ShaderNodeMath", {0: a, 1: b, 2: c}, operation=operation).outputs[0]

    def ramp(value, low, high):
        return node("ShaderNodeMapRange", {0: value, 1: low, 2: high}, interpolation_type="SMOOTHSTEP").outputs[0]

    def mix(factor, a, b):
        made = nodes.new("ShaderNodeMix")
        made.data_type = "RGBA"
        for socket, value in ((made.inputs[0], factor), (made.inputs[6], a), (made.inputs[7], b)):
            if hasattr(value, "is_output"):
                links.new(value, socket)
            else:
                socket.default_value = value if isinstance(value, float) else (*value, 1)
        return made.outputs[2]

    where = node("ShaderNodeNewGeometry")
    place = where.outputs["Position"]

    def noise(scale, detail=4.0):
        return node("ShaderNodeTexNoise", {"Vector": place, "Scale": scale, "Detail": detail}).outputs["Fac"]

    # Thin or sharp parts stand proud and lose their paint first. They are found by
    # looking inwards: there is little metal behind the surface.
    solid = node("ShaderNodeAmbientOcclusion", {"Distance": 0.012}, samples=8, inside=True).outputs["AO"]
    edge = ramp(solid, 0.95, 0.3)
    shade = node("ShaderNodeAmbientOcclusion", {"Distance": 0.06}, samples=12).outputs["AO"]
    height = node("ShaderNodeSeparateXYZ", {0: place}).outputs["Z"]
    tilt = node("ShaderNodeSeparateXYZ", {0: where.outputs["Normal"]}).outputs["Z"]

    tone = math_("MULTIPLY_ADD", noise(9.0), 0.5, 0.75)
    color = node("ShaderNodeVectorMath", {0: (*paint,), "Scale": tone}, operation="SCALE").outputs[0]
    # Scratches and chips: mostly on the proud parts, a few on the flats.
    chipped = ramp(math_("ADD", math_("MULTIPLY", edge, wear * 0.4), noise(45.0, 8.0)), 0.7, 0.76)
    color = mix(math_("MULTIPLY", edge, 0.3), color, tuple(c * 1.7 for c in paint))
    rusty = ramp(math_("ADD", noise(14.0, 6.0), math_("MULTIPLY", math_("SUBTRACT", 1.0, shade), 0.25)), 0.68, 0.8)
    color = mix(math_("MULTIPLY", rusty, 0.75), color, rust)
    color = mix(chipped, color, mix(ramp(noise(50.0), 0.45, 0.6), bare, rust))
    grime = math_("MULTIPLY", ramp(math_("ADD", height, math_("MULTIPLY", noise(18.0), 0.12)), dirt_height + 0.06, 0.03), 0.55)
    color = mix(grime, color, dirt)
    # Painted-in shading: dark corners, and light falling from above.
    light = math_("MULTIPLY", math_("MULTIPLY_ADD", math_("POWER", shade, 1.4), 0.75, 0.25), math_("MULTIPLY_ADD", tilt, 0.45, 1.0))
    color = node("ShaderNodeVectorMath", {0: color, "Scale": light}, operation="SCALE").outputs[0]
    glow = node("ShaderNodeEmission", {"Color": color})
    out = node("ShaderNodeOutputMaterial")
    links.new(glow.outputs[0], out.inputs[0])
    return material


def tinted(name, corner=0.02, mottle=0.12, scale=120.0, stretch=(1, 1, 1), wide=0.0, blotch=0.0):
    """The colour painted on the vertices ("tint"), with painted-in shading and mottling.

    A `stretch` below 1 draws the mottling out along that axis, like wood grain. `wide` adds soft
    shade in hollows that many metres across, such as folds, and `blotch` large uneven patches.
    """
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    tree = material.node_tree
    tree.nodes.clear()

    def node(kind, *inputs, **settings):
        made = tree.nodes.new(kind)
        for key, value in settings.items():
            setattr(made, key, value)
        for i, value in enumerate(inputs):
            if hasattr(value, "is_output"):
                tree.links.new(value, made.inputs[i])
            elif value is not None:
                made.inputs[i].default_value = value
        return made

    tint = node("ShaderNodeAttribute", attribute_name="tint").outputs["Color"]
    where = node("ShaderNodeNewGeometry").outputs
    shade = node("ShaderNodeAmbientOcclusion", samples=16)
    shade.inputs["Distance"].default_value = corner
    place = node("ShaderNodeVectorMath", where["Position"], stretch, operation="MULTIPLY").outputs[0]
    noise = node("ShaderNodeTexNoise", place)
    noise.inputs["Scale"].default_value = scale
    noise.inputs["Detail"].default_value = 5
    up = node("ShaderNodeSeparateXYZ", where["Normal"]).outputs[2]
    dark = node("ShaderNodeMath", shade.outputs["AO"], 0.8, 0.2, operation="MULTIPLY_ADD").outputs[0]
    above = node("ShaderNodeMath", up, 0.28, 1.0, operation="MULTIPLY_ADD").outputs[0]
    spots = node("ShaderNodeMath", noise.outputs["Fac"], mottle * 2, 1 - mottle, operation="MULTIPLY_ADD").outputs[0]
    light = node("ShaderNodeMath", dark, above, operation="MULTIPLY").outputs[0]
    light = node("ShaderNodeMath", light, spots, operation="MULTIPLY").outputs[0]
    if wide:
        hollow = node("ShaderNodeAmbientOcclusion", samples=24)
        hollow.inputs["Distance"].default_value = wide
        soft = node("ShaderNodeMath", hollow.outputs["AO"], 0.7, 0.3, operation="MULTIPLY_ADD").outputs[0]
        light = node("ShaderNodeMath", light, soft, operation="MULTIPLY").outputs[0]
    if blotch:
        patches = node("ShaderNodeTexNoise", where["Position"])
        patches.inputs["Scale"].default_value = 9
        patches.inputs["Detail"].default_value = 3
        uneven = node("ShaderNodeMath", patches.outputs["Fac"], blotch * 2, 1 - blotch, operation="MULTIPLY_ADD").outputs[0]
        light = node("ShaderNodeMath", light, uneven, operation="MULTIPLY").outputs[0]
    color = node("ShaderNodeVectorMath", tint, operation="SCALE")
    tree.links.new(light, color.inputs["Scale"])
    glow = node("ShaderNodeEmission", color.outputs[0])
    node("ShaderNodeOutputMaterial", glow.outputs[0])
    return material


def tint(obj, colors):
    """Sets the vertex colours, one linear (r, g, b) per vertex."""
    import numpy as np
    layer = obj.data.color_attributes.new("tint", "FLOAT_COLOR", "POINT")
    layer.data.foreach_set("color", np.c_[colors, np.ones(len(colors))].astype(np.float32).ravel())


def flat(name, color):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes = material.node_tree.nodes
    nodes.clear()
    glow = nodes.new("ShaderNodeEmission")
    glow.inputs[0].default_value = (*color, 1)
    out = nodes.new("ShaderNodeOutputMaterial")
    material.node_tree.links.new(glow.outputs[0], out.inputs[0])
    return material


# --- texture, export ---

def bake(name, parts, size=512, roughness=0.6, reach=0.008, two_sided=False, shares=None):
    """Paints each (simple, [detailed, ...]) pair into one shared texture.

    It paints at twice the size and shrinks the result, which smooths fine detail.
    Objects that already have a UV layout keep it. `shares` gives some objects a smaller or
    larger share of the texture, as {object: scale}.
    The simple objects end up with one common material. The detailed ones are removed.
    """
    scene = bpy.context.scene
    simple = [low for low, _ in parts]
    unwrapped = [low for low in simple if low.data.uv_layers]
    if len(unwrapped) < len(simple):
        select([low for low in simple if low not in unwrapped])
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.012, scale_to_bounds=False)
        bpy.ops.object.mode_set(mode="OBJECT")
    for low, scale in (shares or {}).items():
        for loop in low.data.uv_layers.active.data:
            loop.uv *= scale
    if unwrapped or shares:
        select(simple)
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.select_all(action="SELECT")
        bpy.ops.uv.pack_islands(margin=0.01, rotate=False)
        bpy.ops.object.mode_set(mode="OBJECT")

    image = bpy.data.images.new(name, size * 2, size * 2)
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    material.use_backface_culling = not two_sided
    nodes = material.node_tree.nodes
    surface = nodes["Principled BSDF"]
    surface.inputs["Roughness"].default_value = roughness
    surface.inputs["Metallic"].default_value = 0
    texture = nodes.new("ShaderNodeTexImage")
    texture.image = image
    nodes.active = texture
    shown = {obj: obj.hide_render for obj in scene.objects}
    for obj in scene.objects:
        obj.hide_render = not any(obj in details for _, details in parts)
    for low in simple:
        low.data.materials.clear()
        low.data.materials.append(material)
        low.hide_render = True

    settings = scene.render.bake
    settings.use_selected_to_active = True
    settings.use_clear = False
    # Paint spreads this far past each part. More would spill onto parts painted earlier.
    settings.margin = max(size // 100, 2)
    settings.cage_extrusion = reach
    settings.max_ray_distance = reach * 2.5
    for low, details in parts:
        low.hide_render = False
        select([*details, low])
        bpy.ops.object.bake(type="EMIT")
        low.hide_render = True
    for obj, hidden in shown.items():
        obj.hide_render = hidden
    for low, details in parts:
        for detail in details:
            bpy.data.objects.remove(detail)
    material.node_tree.links.new(texture.outputs["Color"], surface.inputs["Base Color"])
    image.scale(size, size)
    image.pack()


def animate(name, objects):
    """Puts the keyframes that follow, on any of the objects, into one named animation."""
    action = bpy.data.actions.new(name)
    for obj in objects:
        data = obj.animation_data_create()
        data.action = action
        data.action_slot = action.slots.new(id_type=obj.id_type, name=obj.name)


def finish(pictures="JPEG"):
    """Saves the .blend and exports the .glb. Set obj["smooth"] to round off every edge."""
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH":
            continue
        if not obj.get("smooth"):
            crisp(obj, 50)
            select([obj])
            bpy.ops.object.modifier_apply(modifier="normals")
        obj.data.calc_loop_triangles()
        print(f"model: {obj.name}: {len(obj.data.loop_triangles)} triangles")
    bpy.ops.wm.save_as_mainfile(filepath=BLEND, compress=True)
    bpy.ops.export_scene.gltf(
        filepath=GLB, export_format="GLB", export_yup=True, export_apply=False,
        export_image_format=pictures, export_image_quality=90, export_animation_mode="ACTIONS",
        # Leaves out bones that don't move, so animations of different bones can play together.
        export_optimize_animation_size=True, export_optimize_animation_keep_anim_armature=False,
    )
