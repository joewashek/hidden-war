"""A door of planks with two iron bands, whole and blown in. A general prop: no source describes the doors at Vemork."""
import math
import os
import sys

from mathutils import Vector

sys.path.append(os.path.dirname(__file__))
import breakable
import kit
from breakable import jag

WIDE, TALL, THICK, PLANKS = 1.0, 2.05, 0.045, 5
WOOD, FRESH, IRON = (0.115, 0.08, 0.05), (0.36, 0.25, 0.14), (0.04, 0.042, 0.046)


def build(fine, add):
    each = WIDE / PLANKS

    def plank(part, i, low, high, seed=0):
        """`low` and `high` are heights, or ("torn", height)."""
        steps = 14 if fine else 4
        x0, x1 = -WIDE / 2 + i * each + 0.003, -WIDE / 2 + (i + 1) * each - 0.003
        tone = 0.8 + 0.4 * ((i * 37) % 10) / 10

        def edge(end, shift):
            torn = isinstance(end, tuple)
            z = end[1] if torn else end
            front = [(x0 + (x1 - x0) * k / steps, -THICK / 2, k) for k in range(steps + 1)]
            back = [(x, THICK / 2, k + 0.7) for x, _, k in reversed(front)]
            return [Vector((x, y, z + (jag(k * 14 / steps, 0.13, seed + i) + shift if torn else 0))) for x, y, k in front + back]

        rings = [edge(low, 0), edge(high, 0)]
        add(part, kit.loft("plank", rings), tuple(c * tone for c in WOOD))
        for end, way in ((low, 1), (high, -1)):  # pale where it broke
            if isinstance(end, tuple) and fine:
                add(part, kit.loft("break", [edge(end, 0.001 * -way), edge(end, 0.03 * way)]), FRESH)

    def band(part, z, x0, x1, bend=0.0):
        steps = 8
        rings = []
        for k in range(steps + 1):
            x = x0 + (x1 - x0) * k / steps
            y = -THICK / 2 - 0.004 - bend * (k / steps) ** 2
            rings.append([Vector((x, y - 0.004, z - 0.03)), Vector((x, y + 0.004, z - 0.03)), Vector((x, y + 0.004, z + 0.03)), Vector((x, y - 0.004, z + 0.03))])
        add(part, kit.loft("band", rings), IRON)

    for i in range(PLANKS):
        plank("intact", i, 0.01, TALL)
    for z in (0.35, 1.7):
        band("intact", z, -WIDE / 2 + 0.02, WIDE / 2)
    add("intact", kit.turned("handle", [(0.012, -0.06), (0.012, 0.06)], 16 if fine else 6, Vector((-0.4, -0.06, 1.02)), Vector((1, 0, 0))), IRON)

    # The hinges are on +x. That side holds.
    plank("broken", 4, 0.01, ("torn", 1.86))
    plank("broken", 3, 0.01, ("torn", 0.75), 2)
    plank("broken", 2, 0.01, ("torn", 0.28), 5)
    band("broken", 0.35, WIDE / 2, -0.12, 0.1)
    band("broken", 1.7, WIDE / 2, 0.16, 0.16)
    number = 0
    for i, low, high in ((3, ("torn", 0.8), TALL), (2, ("torn", 0.34), ("torn", 1.2)), (2, ("torn", 1.24), TALL),
                         (1, 0.01, ("torn", 0.95)), (1, ("torn", 1.0), TALL), (0, 0.01, ("torn", 1.35)), (0, ("torn", 1.4), TALL)):
        number += 1
        plank(f"piece-{number}", i, low, high, number)


breakable.make("plank-door", build, look=("wood", 0.015, 0.4, 160.0, (1, 1, 0.05)))
