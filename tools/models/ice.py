"""Icicles and a frozen trickle of water, to hang on rocks and eaves. Their backs are open: put them against something."""
import math
import os
import random
import sys

import numpy as np
from mathutils import Vector

sys.path.append(os.path.dirname(__file__))
import kit

kit.start()
ice = kit.tinted("ice", corner=0.15, mottle=0.10, scale=5.0, stretch=(1, 1, 0.15))


def hanging(name, seed, width, height, count, thick, x):
    """Rows of icicles, widest at the top and grown together there. The top edge is at its origin."""
    rnd = random.Random(seed)
    pairs = []
    spikes = []
    for i in range(count):
        t = (i + 0.5) / count
        at = Vector(((t - 0.5) * width + rnd.uniform(-0.3, 0.3) * width / count, rnd.uniform(-0.35, 0) * thick, 0))
        long = height * rnd.uniform(0.35, 1) * (0.65 + 0.35 * math.sin(t * math.pi))
        radius = thick * rnd.uniform(0.6, 1.0)
        spikes.append((at, long, radius))
    for sides, steps, kind in ((7, 4, "simple"), (18, 24, "detailed")):
        vertices, faces = [], []
        for at, long, radius in spikes:
            first = len(vertices)
            for s in range(steps + 1):
                t = s / steps
                r = radius * ((1 - t) ** 0.7 * 0.9 + 0.02)
                if kind == "detailed":
                    r *= 1 + 0.07 * math.sin(t * long * 22 + at.x * 9)
                for k in range(sides):
                    a = 2 * math.pi * k / sides
                    vertices.append(at + Vector((math.cos(a) * r, math.sin(a) * r, 0.05 - t * long)))
            for s in range(steps):
                for k in range(sides):
                    a, b = first + s * sides + k, first + s * sides + (k + 1) % sides
                    faces.append((a, a + sides, b + sides, b))
        pairs.append(kit.mesh(name if kind == "simple" else f"{name}-{kind}", [v + Vector((x, 0, 0)) for v in vertices], faces, ice if kind == "detailed" else None))
    simple, detailed = pairs
    z = np.array([v.co.z for v in detailed.data.vertices]) / height
    kit.tint(detailed, np.outer(1 + z * 0.35, (0.0, 0.0, 0.0)) + np.array((0.42, 0.55, 0.62)) + np.outer(1 + z, (0.22, 0.17, 0.14)))
    simple["smooth"] = True
    return simple, [detailed], x


made = [hanging("icicles-1", 1, 1.6, 0.9, 13, 0.075, 0), hanging("ice-fall-1", 4, 2.6, 4.2, 15, 0.27, 4)]
kit.bake("ice", [(simple, details) for simple, details, _ in made], 256, roughness=0.35, reach=0.06)
for simple, _, x in made:
    for v in simple.data.vertices:
        v.co.x -= x
    simple.location.x = x
kit.finish()
