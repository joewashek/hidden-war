"""A steel-framed factory window, whole and blown out. Documented: the explosion damaged windows at Vemork. See
docs/missions/vemork.md. The size and the number of panes are our choice."""
import math
import os
import random
import sys

from mathutils import Vector

sys.path.append(os.path.dirname(__file__))
import breakable
import kit

WIDE, TALL, ACROSS, UP = 1.2, 1.4, 3, 4
PAINT = (0.07, 0.085, 0.08)


def bulge(x, z):
    """How far the blast pushed the frame out, towards -y."""
    return 0.17 * math.cos(math.pi * x / WIDE) * math.sin(math.pi * z / TALL) * (1 + 0.5 * math.sin(x * 9 + z * 6))


def build(fine, add):
    def bar(part, a, b, half, bent):
        steps = 16 if bent and fine else 6 if bent else 1
        a, b = Vector(a), Vector(b)
        side = Vector((half, 0, 0)) if abs((b - a).z) > abs((b - a).x) else Vector((0, 0, half))
        rings = []
        for k in range(steps + 1):
            p = a + (b - a) * k / steps
            if bent:
                p = p + Vector((0.02 * math.sin(p.z * 8), -bulge(p.x, p.z), 0.015 * math.sin(p.x * 11)))
            deep = Vector((0, 0.018, 0))
            rings.append([p - side - deep, p + side - deep, p + side + deep, p - side + deep])
        add(part, kit.loft("bar", rings), PAINT)

    for part, bent in (("intact", False), ("broken", True)):
        for x in (-WIDE / 2, WIDE / 2):
            bar(part, (x, 0, 0), (x, 0, TALL), 0.025, False)
        for z in (0, TALL):
            bar(part, (-WIDE / 2, 0, z), (WIDE / 2, 0, z), 0.025, False)
        for i in range(1, ACROSS):
            x = -WIDE / 2 + WIDE * i / ACROSS
            bar(part, (x, 0, 0), (x, 0, TALL), 0.012, bent)
        for i in range(1, UP):
            z = TALL * i / UP
            bar(part, (-WIDE / 2, 0, z), (WIDE / 2, 0, z), 0.012, bent)


def panes():
    dice = random.Random(4)
    made = {"intact": [[(-WIDE / 2, 0, 0), (WIDE / 2, 0, 0), (WIDE / 2, 0, TALL), (-WIDE / 2, 0, TALL)]], "broken": []}
    w, h = WIDE / ACROSS, TALL / UP
    number = 0
    for i in range(ACROSS):
        for j in range(UP):
            x, z = -WIDE / 2 + i * w, j * h
            # Splinters left in the corners
            for cx, cz, sx, sz in ((x, z, 1, 1), (x + w, z, -1, 1), (x, z + h, 1, -1), (x + w, z + h, -1, -1)):
                if dice.random() < 0.6:
                    a, b = dice.uniform(0.06, 0.2), dice.uniform(0.06, 0.22)
                    y = -bulge(cx, cz)
                    made["broken"].append([(cx, y, cz), (cx + sx * a, y, cz), (cx + sx * a * 0.35, y, cz + sz * b * 0.4), (cx, y, cz + sz * b)])
            number += 1
            turn, points = dice.uniform(0, 6), []
            for k in range(dice.choice((3, 4, 5))):
                a = turn + k * 2 * math.pi / 4.4
                r = dice.uniform(0.05, 0.16)
                points.append((x + w / 2 + r * math.cos(a), 0, z + h / 2 + r * math.sin(a)))
            made[f"piece-{number}"] = [points]
    return made


breakable.make("factory-window", build, panes, size=256)
