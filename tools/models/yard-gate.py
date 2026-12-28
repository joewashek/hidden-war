"""A two-leaf iron gate, 3.6 m wide. Documented for Vemork: a gate with a chain on it, by some accounts across the
railway. Its look and size are our choice. See docs/missions/vemork.md."""
import os
import sys

sys.path.append(os.path.dirname(__file__))
from prop import box, make, round_

LEAF, TALL = 1.75, 2.1
PAINT, POST = (0.075, 0.085, 0.085), (0.2, 0.195, 0.185)


def build(fine, add):
    for side in (-1, 1):
        x = side * (LEAF + 0.17)
        add('yard-gate', box((x - 0.13, x + 0.13), (-0.13, 0.13), (-0.4, TALL + 0.25)), POST, 'concrete', 0.012)
        for z in (0.35, 1.8):
            add('yard-gate', round_([(0.022, -0.09), (0.022, 0.09)], 12 if fine else 6, (side * (LEAF + 0.02), 0, z)), PAINT, 'iron', 0)
    for side, leaf in ((-1, 'leaf-left'), (1, 'leaf-right')):
        def span(a, b):
            return tuple(sorted((side * a, side * b)))
        for a, b in ((0.02, 0.07), (LEAF - 0.05, LEAF)):
            add(leaf, box(span(a, b), (-0.025, 0.025), (0.08, TALL)), PAINT, 'rusty')
        for z in (0.08, 0.95, TALL - 0.05):
            add(leaf, box(span(0.07, LEAF - 0.05), (-0.02, 0.02), (z, z + 0.05)), PAINT, 'rusty')
        for i in range(1, 12):
            at = 0.07 + i * (LEAF - 0.12) / 12
            add(leaf, round_([(0.009, 0.1), (0.009, TALL + 0.06), (0.001, TALL + 0.13)], 10 if fine else 4, (side * at, 0, 0)), PAINT, 'iron', 0)


make('yard-gate', build, {'leaf-left': (-LEAF - 0.02, 0, 0), 'leaf-right': (LEAF + 0.02, 0, 0)})
