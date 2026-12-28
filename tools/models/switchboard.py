"""An electrical switchboard with meters and knife switches. A general machine of the time, not a reconstruction. The wall is at y = 0."""
import math
import os
import sys

sys.path.append(os.path.dirname(__file__))
from prop import box, make, round_

SLATE, FRAME, BRASS, FACE = (0.045, 0.048, 0.052), (0.07, 0.08, 0.08), (0.34, 0.24, 0.09), (0.6, 0.58, 0.5)


def build(fine, add):
    for x in (-0.95, 0.95):
        add('switchboard', box((x - 0.03, x + 0.03), (-0.3, -0.02), (0, 2.1)), FRAME, 'painted')
    for i in range(3):
        x = -0.92 + i * 0.6133
        add('switchboard', box((x + 0.004, x + 0.609), (-0.3, -0.27), (0.45, 2.0)), SLATE, 'plain', 0.004)
        middle = x + 0.3066
        for j, z in enumerate((1.76, 1.5)):
            for dx in ((-0.14, 0.14) if j == 0 else (0,)):
                r = 0.095 if j == 0 else 0.11
                at = (middle + dx, -0.3, z)
                add('switchboard', round_([(r, 0), (r, 0.05), (r - 0.012, 0.058)], 32 if fine else 12, at, (0, -1, 0)), (0.03, 0.03, 0.03), 'iron', 0)
                add('switchboard', round_([(r - 0.012, 0.0585), (0.001, 0.0605)], 32 if fine else 12, at, (0, -1, 0)), FACE, 'plain', 0)
                if fine:
                    for k in range(9):
                        a = math.pi * (0.15 + 0.7 * k / 8)
                        c = (at[0] + math.cos(a) * r * 0.68, at[2] + math.sin(a) * r * 0.68)
                        add('switchboard', box((c[0] - 0.002, c[0] + 0.002), (-0.3625, -0.360), (c[1] - 0.007, c[1] + 0.007)), (0.03, 0.03, 0.03), 'plain', 0)
                    add('switchboard', box((at[0] - 0.0018, at[0] + 0.0018), (-0.3645, -0.360), (z - 0.01, z + r * 0.62)), (0.03, 0.03, 0.03), 'plain', 0)
        for dx in (-0.09, 0, 0.09):
            for z in (1.02, 1.2):
                add('switchboard', box((middle + dx - 0.014, middle + dx + 0.014), (-0.33, -0.3), (z - 0.03, z + 0.03)), BRASS, 'plain')
            add('switchboard', box((middle + dx - 0.004, middle + dx + 0.004), (-0.352, -0.325), (1.0, 1.23)), BRASS, 'plain', 0.001)
        add('switchboard', box((middle - 0.12, middle + 0.12), (-0.37, -0.35), (0.99, 1.012)), (0.03, 0.025, 0.02), 'plain')
        add('switchboard', round_([(0.012, 0), (0.016, 0.08), (0.001, 0.09)], 12 if fine else 6, (middle, -0.36, 1.0), (0, -1, 0)), (0.03, 0.02, 0.015), 'plain', 0)
        add('switchboard', box((middle - 0.07, middle + 0.07), (-0.31, -0.3), (0.72, 0.8)), FACE if i == 1 else BRASS, 'plain', 0.002)
    add('switchboard', box((-0.92, 0.92), (-0.28, -0.05), (0.38, 0.45)), FRAME, 'painted')


make('switchboard', build)
