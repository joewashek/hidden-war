"""A plain office desk with drawers, and a chair. General props, 'desk' and 'chair', side by side in one file."""
import os
import sys

sys.path.append(os.path.dirname(__file__))
from prop import box, make, round_

WOOD, DARK, BRASS = (0.15, 0.095, 0.055), (0.11, 0.07, 0.042), (0.25, 0.19, 0.09)


def build(fine, add):
    add('desk', box((-0.72, 0.72), (-0.37, 0.37), (0.735, 0.77)), WOOD, 'wood-x', 0.006)
    for side in (-1, 1):
        x = sorted((side * 0.3, side * 0.68)) if side == 1 else (-0.68, -0.64)
        add('desk', box(x, (-0.33, 0.33), (0.0 if side == -1 else 0.06, 0.735)), DARK, 'wood')
    add('desk', box((-0.64, 0.3), (0.28, 0.3), (0.3, 0.735)), DARK, 'wood-x')
    add('desk', box((-0.64, 0.3), (-0.33, -0.31), (0.64, 0.735)), DARK, 'wood-x')
    for i in range(4):
        z = 0.09 + i * 0.16
        if fine:
            add('desk', box((0.315, 0.665), (-0.345, -0.33), (z, z + 0.145)), WOOD, 'wood-x', 0.005)
        add('desk', round_([(0.007, 0), (0.016, 0.018), (0.012, 0.026), (0.001, 0.028)], 16 if fine else 6, (0.49, -0.342 if fine else -0.33, z + 0.075), (0, -1, 0)), BRASS, 'plain', 0)
    # Chair
    for x in (-0.19, 0.19):
        add('chair', box((x - 0.018, x + 0.018), (-0.2, -0.164), (0, 0.44)), DARK, 'wood')
        add('chair', box((x - 0.018, x + 0.018), (0.164, 0.2), (0, 0.9)), DARK, 'wood')
        add('chair', box((x - 0.012, x + 0.012), (-0.17, 0.17), (0.16, 0.19)), DARK, 'wood')
    add('chair', box((-0.215, 0.215), (-0.215, 0.215), (0.44, 0.465)), WOOD, 'wood-x', 0.008)
    for z in (0.62, 0.8):
        add('chair', box((-0.18, 0.18), (0.172, 0.19), (z, z + 0.07)), WOOD, 'wood-x')


make('desk', build, loose=True)
