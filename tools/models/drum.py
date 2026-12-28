"""A 200-litre steel drum. A general prop: size and hoops as such drums commonly are, colour our choice."""
import math
import os
import sys

sys.path.append(os.path.dirname(__file__))
from prop import make, round_

R, H = 0.285, 0.88


def build(fine, add):
    sides = 48 if fine else 16
    hoop = [(R, 0.28), (R + 0.014, 0.292), (R + 0.014, 0.308), (R, 0.32)]
    profile = [(R - 0.02, 0.0), (R + 0.008, 0.004), (R + 0.008, 0.022), (R, 0.03)]
    if fine:
        profile += [(R, 0.12), (R + 0.004, 0.14), (R, 0.16)]
    profile += hoop + [(r, z + 0.28) for r, z in hoop]
    profile += [(R, H - 0.03), (R + 0.008, H - 0.022), (R + 0.008, H - 0.002), (R - 0.012, H), (R - 0.014, H - 0.02), (0.001, H - 0.02)]
    add('drum', round_(profile, sides), (0.13, 0.15, 0.155), 'rusty', 0)
    for x, r in ((0.19, 0.032), (-0.2, 0.02)):
        add('drum', round_([(r, -0.02), (r, 0.0), (r * 0.6, 0.004)], 16 if fine else 6, (x, 0, H)), (0.09, 0.095, 0.1), 'iron', 0.002)


make('drum', build)
