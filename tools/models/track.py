"""3 m of railway along x. Documented for Vemork: a railway into the plant. Assumed: the standard gauge of 1,435 mm,
wooden sleepers and flat-bottomed rails."""
import os
import sys

from mathutils import Vector

sys.path.append(os.path.dirname(__file__))
import kit
from prop import box, make, round_

HALF = 1.435 / 2


def build(fine, add):
    full = [(-0.055, 0), (0.055, 0), (0.055, 0.01), (0.008, 0.028), (0.007, 0.092), (0.032, 0.102), (0.032, 0.128), (0.025, 0.134),
            (-0.025, 0.134), (-0.032, 0.128), (-0.032, 0.102), (-0.007, 0.092), (-0.008, 0.028), (-0.055, 0.01)]
    simple = [full[i] for i in (0, 1, 3, 4, 5, 7, 8, 10, 11, 12)]
    for side in (-1, 1):
        y = side * (HALF + 0.032)
        rings = [[Vector((x, y + a, 0.12 + b)) for a, b in (full if fine else simple)] for x in (0, 3)]
        add('track', kit.loft('rail', rings), (0.11, 0.075, 0.055), 'rusty', 0)
        add('track', box((0, 3), (y - 0.022, y + 0.022), (0.2535, 0.2548)), (0.33, 0.33, 0.33), 'plain', 0)  # worn bright
        if fine:
            for i in range(5):
                for off in (-0.075, 0.075):
                    add('track', round_([(0.014, 0), (0.012, 0.022)], 8, (0.3 + i * 0.6, y + off, 0.125)), (0.1, 0.07, 0.05), 'rusty', 0)
    for i in range(5):
        x = 0.3 + i * 0.6
        tone = 0.075 + 0.02 * ((i * 3) % 4) / 4
        add('track', box((x - 0.12, x + 0.12), (-1.25, 1.25), (-0.04, 0.12)), (tone, tone * 0.85, tone * 0.72), 'wood-x', 0.012)


make('track', build)
