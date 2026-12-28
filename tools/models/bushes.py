"""Low plants: juniper, a thicket of bare scrub, heather and dead grass. Our own shapes, from the general look
of each. The thicket stands for willow and young birch alike."""
import math
import os
import sys

from mathutils import Vector

sys.path.append(os.path.dirname(__file__))
import kit
import plant_shape as plants

kit.start()
green = plants.paint("juniper", (0.045, 0.068, 0.038))
grey = plants.paint("juniper-grey", (0.075, 0.095, 0.070))
twig = plants.paint("scrub", (0.085, 0.052, 0.040))
brown = plants.paint("heather", (0.095, 0.055, 0.036))
straw = plants.paint("straw", (0.30, 0.225, 0.12))
QUARTER = 0.25


def inside(left, p):
    return left + 0.01 < p.x < left + QUARTER - 0.01 and 0.012 < p.y < 0.488


def juniper(left):
    sprig = plants.Sprig(1)
    rnd = sprig.random

    def grow(start, angle, length, level):
        end = Vector(start) + Vector((math.cos(angle), math.sin(angle), rnd.uniform(-0.1, 0.1))) * length
        if not inside(left, end):
            return
        sprig.twig(twig, start, end, 0.003 / (level + 1), 0.001)
        sprig.needles(green if rnd.random() < 0.6 else grey, start, end, 0.014, 0.0014, 0.0022, 48)
        sprig.snow(Vector(start).lerp(end, 0.4), end, 0.012, 0.5)
        if level < 2:
            for i in range(9 if level == 0 else 5):
                for turn in (-1, 1):
                    grow(Vector(start).lerp(end, 0.12 + 0.095 * i if level == 0 else 0.2 + 0.15 * i), angle + turn * math.radians(rnd.uniform(18, 38)),
                         (0.15 if level == 0 else 0.055) * rnd.uniform(0.7, 1.1) * (1.15 - 0.07 * i), level + 1)

    grow((left + 0.125, 0.015, 0), math.pi / 2, 0.44, 0)
    return sprig


def scrub(left):
    sprig = plants.Sprig(5)
    rnd = sprig.random

    def grow(start, angle, length, level):
        here = Vector(start)
        for i in range(4):
            there = here + Vector((math.cos(angle), math.sin(angle), 0)) * length / 4
            if not inside(left, there):
                return
            sprig.twig(twig, here, there, (0.0032, 0.002, 0.0013)[level])
            sprig.snow(here, there, 0.0045, 0.45)
            here = there
            angle += rnd.uniform(-0.1, 0.1)
            if level < 2:
                for turn in (-1, 1):
                    grow(here, angle + turn * math.radians(rnd.uniform(16, 34)), length * rnd.uniform(0.4, 0.6), level + 1)

    for lean in (-0.10, 0.02, 0.13):
        grow((left + 0.125 + lean * 0.2, 0.012, 0), math.pi / 2 - lean * 1.6, 0.40, 0)
    return sprig


def heather(left):
    sprig = plants.Sprig(8)
    rnd = sprig.random
    for _ in range(26):
        start = Vector((left + rnd.uniform(0.07, 0.18), 0.012, rnd.uniform(-0.02, 0.02)))
        end = start + Vector((rnd.uniform(-0.055, 0.055), rnd.uniform(0.2, 0.44), 0))
        sprig.twig(twig, start, end, 0.0022, 0.0012)
        sprig.needles(brown if rnd.random() < 0.75 else green, start.lerp(end, 0.3), end, 0.012, 0.0024, 0.006, 32)
        sprig.snow(start.lerp(end, 0.6), end, 0.010, 0.4)
    return sprig


def grass(left):
    sprig = plants.Sprig(9)
    rnd = sprig.random
    for _ in range(34):
        here = Vector((left + rnd.uniform(0.09, 0.16), 0.01, rnd.uniform(-0.02, 0.02)))
        angle, bend, length = math.pi / 2 + rnd.uniform(-0.35, 0.35), rnd.uniform(-0.35, 0.35), rnd.uniform(0.05, 0.10)
        for i in range(5):
            there = here + Vector((math.cos(angle), math.sin(angle), 0)) * length
            if not inside(left, there):
                break
            sprig.twig(straw, here, there, 0.0030 * (1 - i * 0.17), 0.0030 * (0.83 - i * 0.17))
            if i > 2:
                sprig.snow(here, there, 0.006, 0.12)
            here, angle = there, angle + bend
    return sprig


sprigs = [juniper(0), scrub(QUARTER), heather(QUARTER * 2), grass(QUARTER * 3)]
leaves = plants.photograph("bushes", sprigs)


def bush(name, seed, column, x, count, spread, height, lean, wide, sunk=0.05):
    """Upright cards standing around the middle and leaning outwards."""
    made = plants.Plant(seed)
    rnd = made.random
    for i in range(count):
        way = 2.4 * i + rnd.uniform(-0.3, 0.3)
        far = math.sqrt(i / count)
        out = Vector((math.cos(way), math.sin(way), 0))
        foot = out * spread * far * rnd.uniform(0.7, 1.1) - plants.UP * sunk
        tall = height * rnd.uniform(0.75, 1.1) * (1.05 - 0.35 * far)
        go = (plants.UP + out * lean * (0.25 + far)).normalized()
        angle = rnd.uniform(0, math.pi)
        side = Vector((math.cos(angle), math.sin(angle), 0))
        w = wide * tall
        # The picture stands upright, so its width runs across the card
        first = len(made.points)
        made.card([foot, foot + go * tall * 0.5, foot + go * tall + out * tall * lean * 0.15], side, (w, w, w), (0, 0, 1, 1), (0, 0, -0.2 * height), kind=0)
        for p in range(first, len(made.points)):
            u, v = made.places[p]
            made.places[p] = (column * QUARTER + v * QUARTER, u * 0.5)
    made.build(name, [leaves], x)


bush("juniper-1", 1, 0, 0, 22, 0.55, 1.35, 0.55, 0.62, 0.22)
bush("juniper-2", 2, 0, 2.5, 14, 0.24, 2.2, 0.14, 0.36, 0.36)
bush("scrub-1", 3, 1, 5, 16, 0.6, 2.2, 0.42, 0.62)
bush("scrub-2", 4, 1, 7.5, 9, 0.3, 1.2, 0.45, 0.66)
bush("heather-1", 5, 2, 9.5, 12, 0.42, 0.42, 0.6, 0.75)
bush("grass-1", 6, 3, 11, 8, 0.22, 0.55, 0.5, 0.7)
kit.finish(pictures="WEBP")
