"""Norway spruce (Picea abies), five sizes. Our own shapes, from the general look of the species:
a narrow cone, branches down to the ground, hanging twigs."""
import math
import os
import sys

from mathutils import Vector

sys.path.append(os.path.dirname(__file__))
import kit
import plant_shape as plants

kit.start()
green = plants.paint("needles", (0.032, 0.058, 0.024))
fresh = plants.paint("fresh-needles", (0.050, 0.080, 0.030))
wood = plants.paint("wood", (0.085, 0.050, 0.032))

bough = plants.Sprig(3)
rnd = bough.random


def shoot(start, angle, length, level):
    start = Vector(start)
    way = Vector((math.cos(angle), math.sin(angle), rnd.uniform(-0.05, 0.05)))
    end = start + way * length
    bough.twig(wood, start, end, 0.0035 / (level + 1), 0.0012)
    bough.needles(green if rnd.random() < 0.7 else fresh, start, end, 0.017, 0.0016, 0.0024)
    bough.snow(start.lerp(end, 0.08), end, 0.014 if level else 0.016, 0.5)
    return start, end


start, end = shoot((0.015, 0.25, 0), 0, 0.955, 0)
x = 0.05
while x < 0.95:
    for side in (-1, 1):
        t = x + rnd.uniform(-0.01, 0.01)
        length = min(0.235, 0.05 + 0.34 * (1 - t) ** 0.8, 0.10 + 0.9 * t) * rnd.uniform(0.78, 1.0)
        angle = side * math.radians(rnd.uniform(48, 64))
        a, b = shoot((t, 0.25, 0.004), angle, length, 1)
        along = 0.045
        while along < length - 0.03:
            for turn in (-1, 1):
                shoot(a.lerp(b, along / length), angle + turn * math.radians(rnd.uniform(38, 52)), min(0.055, (length - along) * 0.7), 2)
            along += 0.034
    x += 0.043
needles = plants.photograph("spruce-needles", [bough])
bark = plants.bark("spruce", 128, 512)


def spruce(name, seed, height, spread, x):
    tree = plants.Plant(seed)
    rnd = tree.random
    lean = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), 0)) * 0.012 * height

    def trunk(z):
        return lean * (z / height) ** 2 + Vector((0, 0, z))

    foot = 0.013 * height + 0.02
    steps = [-0.25, 0.15, 0.6, height * 0.35, height * 0.7, height]
    tree.limb([trunk(z) if z > 0 else Vector((0, 0, z)) for z in steps],
              [foot * 1.5, foot * 1.15, foot, foot * 0.68, foot * 0.34, 0.008], 7, (0, 0.95))
    z, turn = 0.05 * height, 0.0
    while z < height * 0.975:
        t = z / height
        reach = spread * min((1 - t) ** 0.85, 0.72 + 1.2 * t) + 0.10
        count = 6 if t < 0.6 else 5 if t < 0.85 else 4
        for i in range(count):
            angle = turn + 2 * math.pi * i / count + rnd.uniform(-0.25, 0.25)
            out = Vector((math.cos(angle), math.sin(angle), 0))
            length = reach * rnd.uniform(0.78, 1.12)
            base = trunk(z + rnd.uniform(-0.30, 0.30) * (1 - t))
            # Down and up again at the tip. Near the top they point upwards.
            rise = 0.75 * max(t - 0.62, 0) / 0.38
            drop = (0.50 - 0.2 * t) * (1 - rise) * rnd.uniform(0.75, 1.3)
            path = [base, base + out * length * 0.5 + plants.UP * length * (rise * 0.4 - drop * 0.62),
                    base + out * length + plants.UP * length * (rise * 0.75 - drop * 0.78)]
            wide = length * 0.72 + 0.14
            tree.card(path, out.cross(plants.UP), (wide * 0.8, wide, wide * 0.8), (0.0, 0.01, 1.0, 0.49),
                      trunk(max(z - 0.35, 0)), fold=0.34 * (1 - rise * 0.6))
        turn += 0.6 + rnd.uniform(-0.2, 0.2)
        z += (0.040 - 0.016 * t) * height * (14 / height) ** 0.35
    tree.card([trunk(height - 0.35), trunk(height + 0.22)], (1, 0, 0), (0.2, 0.2), (0.45, 0.05, 1, 0.45), trunk(height - 1))
    tree.card([trunk(height - 0.35), trunk(height + 0.22)], (0, 1, 0), (0.2, 0.2), (0.45, 0.05, 1, 0.45), trunk(height - 1))
    tree.build(name, [bark, needles], x)


spruce("spruce-1", 1, 15.0, 2.35, 0)
spruce("spruce-2", 2, 10.5, 1.95, 6)
spruce("spruce-3", 5, 3.2, 0.95, 10)
spruce("spruce-4", 6, 2.0, 0.62, 12.5)
spruce("spruce-5", 9, 1.15, 0.40, 14.2)
kit.finish(pictures="WEBP")
