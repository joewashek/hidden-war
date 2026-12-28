"""A concrete fence post with an iron arm for barbed wire. Documented for Vemork: a fence, and barbed wire. The look
is our choice."""
import os
import sys

from mathutils import Vector

sys.path.append(os.path.dirname(__file__))
import kit
from prop import box, make, round_


def build(fine, add):
    rings = [[Vector((a * h, b * h, z)) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for h, z in ((0.075, -0.5), (0.07, 0.0), (0.055, 2.25), (0.045, 2.3))]
    add('fence-post', kit.loft('post', rings), (0.25, 0.245, 0.235), 'concrete', 0.01)
    path = [(0, 0, 2.2), (0, 0, 2.4), (0, 0.08, 2.52), (0, 0.3, 2.74)]
    add('fence-post', kit.tube('arm', [Vector(p) for p in path], 0.014, 10 if fine else 5), (0.08, 0.075, 0.07), 'iron', 0)
    for z in (0.15, 1.15, 2.15):
        add('fence-post', box((-0.066, 0.066), (-0.076, 0.076), (z - 0.008, z + 0.008)), (0.09, 0.075, 0.06), 'rusty', 0)


make('fence-post', build, size=256)
