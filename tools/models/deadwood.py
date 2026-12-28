"""Dead wood: a sawn stump, a fallen trunk and a broken dead pine."""
import math
import os
import sys

import numpy as np
from mathutils import Vector

sys.path.append(os.path.dirname(__file__))
import kit
import plant_shape as plants

kit.start()
bark = plants.bark("pine", 256, 512)
size = 128
y, x = np.mgrid[0:size, 0:size] / (size - 1) * 2 - 1
far = np.hypot(x, y) + (plants.noise(size, size, 4, 4, 3) - 0.5) * 0.10
rings = 0.5 + 0.5 * np.sin(far * 70)
color = plants.mixed((0.60, 0.50, 0.36), (0.47, 0.37, 0.25), rings) * (0.80 + 0.4 * plants.noise(size, size, 16, 16, 8)[..., None])
color = plants.mixed(color, (0.24, 0.18, 0.14), plants.between(0.90, 0.98, far))
wood = plants.material("cut-wood", plants.picture("cut-wood", color, "JPEG"))


def end(plant, middle, way, radius, sides, jag=0.0):
    """Closes a trunk with its rings, or with splinters."""
    middle, way = Vector(middle), Vector(way).normalized()
    side = way.orthogonal().normalized()
    up = way.cross(side)
    rnd = plant.random
    inner, outer = [], []
    for k in range(sides + 1):
        a = 2 * math.pi * k / sides
        out = side * math.cos(a) + up * math.sin(a)
        lift = way * (jag * rnd.random() if 0 < k < sides else 0)
        outer.append((middle + out * radius, (way + out * 0.3).normalized(), (0.5 + 0.49 * math.cos(a), 0.5 + 0.49 * math.sin(a))))
        inner.append((middle + out * radius * (0.45 if jag else 0.02) + lift, way, (0.5 + 0.2 * math.cos(a), 0.5 + 0.2 * math.sin(a)) if jag else (0.5, 0.5)))
    plant._grid([outer, inner] + ([[(middle, way, (0.5, 0.5))] * (sides + 1)] if jag else []), 1)


stump = plants.Plant(1)
stump.limb([(0, 0, -0.2), (0, 0, 0.06), (0.01, 0, 0.2), (0.01, 0, 0.42)], [0.36, 0.27, 0.215, 0.20], 10, (0, 0.12))
end(stump, (0.01, 0, 0.42), (0.05, 0, 1), 0.20, 10)
for a in (0.4, 2.3, 4.1, 5.3):
    out = Vector((math.cos(a), math.sin(a), 0))
    stump.limb([out * 0.12 + Vector((0, 0, 0.16)), out * 0.30 + Vector((0, 0, 0.05)), out * 0.50 - Vector((0, 0, 0.10))], [0.11, 0.085, 0.05], 6, (0, 0.1))
stump.build("stump-1", [bark, wood], 0)

log = plants.Plant(2)
log.limb([(-3.1, 0, 0.17), (-1.5, 0.05, 0.155), (0.4, 0.02, 0.15), (2.0, -0.10, 0.13), (3.3, -0.16, 0.10)], [0.205, 0.19, 0.165, 0.13, 0.09], 9, (0.05, 0.75))
end(log, (-3.1, 0, 0.17), (-1, 0.03, 0), 0.205, 9, 0.35)
end(log, (3.3, -0.16, 0.10), (1, 0, 0), 0.09, 9)
for at, way, long in ((0.6, (0.4, 0.8, 0.5), 0.7), (1.3, (0.4, -0.5, 0.9), 0.9), (2.0, (0.5, 0.5, 0.8), 0.6), (2.5, (0.5, -0.9, 0.2), 0.5)):
    base = Vector((at, -0.03 * at, 0.14))
    log.limb([base, base + Vector(way) * long * 0.5, base + Vector(way) * long + Vector((0.05, 0, 0.05))], [0.035, 0.025, 0.008], 4, (0.5, 0.6))
log.build("log-1", [bark, wood], 5)

snag = plants.Plant(3)
rnd = snag.random
snag.limb([(0, 0, -0.25), (0, 0, 0.15), (0.03, 0, 1), (0.10, 0.03, 3.2), (0.12, 0.10, 5.6)], [0.29, 0.22, 0.18, 0.15, 0.115], 9, (0, 0.35))
end(snag, (0.12, 0.10, 5.6), (0, 0, 1), 0.115, 9, 0.7)
for i in range(9):
    height = 1.9 + i * 0.40
    way = i * 2.4
    out = Vector((math.cos(way), math.sin(way), rnd.uniform(-0.25, 0.25)))
    base = Vector((0.10, 0.05, height))
    long = rnd.uniform(0.4, 1.3)
    snag.limb([base, base + out * long * 0.5 + plants.UP * 0.04, base + out * long - plants.UP * 0.08], [0.032, 0.02, 0.006], 4, (0.15, 0.25))
snag.build("snag-1", [bark, wood], 10)
kit.finish()
