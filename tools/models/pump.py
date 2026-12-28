"""An electric motor driving a pump, bolted to one base. A general machine, not a reconstruction of anything at Vemork."""
import math
import os
import sys

from mathutils import Vector

sys.path.append(os.path.dirname(__file__))
import kit
from prop import box, make, round_

GREEN, IRON, STEEL = (0.075, 0.1, 0.085), (0.06, 0.06, 0.062), (0.3, 0.3, 0.3)


def build(fine, add):
    sides = 48 if fine else 14
    axis, z = (1, 0, 0), 0.52
    add('pump', box((-0.85, 0.85), (-0.33, 0.33), (0, 0.16)), (0.24, 0.235, 0.225), 'concrete', 0.012)
    for y in (-0.22, 0.22):
        add('pump', box((-0.78, 0.78), (y - 0.04, y + 0.04), (0.16, 0.24)), IRON, 'iron')
    # Motor
    add('pump', round_([(0.09, -0.74), (0.2, -0.72), (0.25, -0.68), (0.25, -0.66), (0.235, -0.64), (0.235, -0.16), (0.25, -0.14), (0.25, -0.12), (0.2, -0.08), (0.06, -0.06)], sides, (0, 0, z), axis), GREEN, 'painted', 0)
    if fine:
        for k in range(28):
            a = 2 * math.pi * k / 28
            fin = box((-0.62, -0.18), (-0.004, 0.004), (0.225, 0.262))
            fin.rotation_euler.x = a
            fin.location = (0, 0, z)
            kit.select([fin])
            import bpy
            bpy.ops.object.transform_apply(location=True, rotation=True, scale=False)
            add('pump', fin, GREEN, 'painted', 0)
    for x in (-0.62, -0.2):
        add('pump', box((x - 0.05, x + 0.05), (-0.25, 0.25), (0.24, 0.36)), GREEN, 'painted', 0.008)
    add('pump', box((-0.5, -0.3), (-0.07, 0.07), (z + 0.22, z + 0.33)), GREEN, 'painted', 0.006)
    # Shaft and coupling
    add('pump', round_([(0.028, -0.1), (0.028, 0.3)], sides, (0, 0, z), axis), STEEL, 'plain', 0)
    add('pump', round_([(0.09, 0.0), (0.09, 0.045), (0.075, 0.05), (0.09, 0.055), (0.09, 0.1)], sides, (0, 0, z), axis), IRON, 'iron', 0.003)
    # Pump house: a snail with its inlet at the end and its outlet up
    add('pump', round_([(0.06, 0.2), (0.12, 0.24), (0.26, 0.3), (0.29, 0.34), (0.29, 0.44), (0.26, 0.48), (0.12, 0.54), (0.1, 0.56), (0.1, 0.66), (0.14, 0.665), (0.14, 0.7), (0.001, 0.7)], sides, (0, 0, z), axis), GREEN, 'painted', 0)
    add('pump', round_([(0.1, 0.1), (0.075, 0.38), (0.115, 0.385), (0.115, 0.42), (0.001, 0.42)], sides, (0.39, -0.16, z), (0, 0, 1)), GREEN, 'painted', 0)
    add('pump', box((0.3, 0.48), (-0.2, 0.2), (0.24, 0.36)), GREEN, 'painted', 0.008)
    add('pump', round_([(0.05, 0), (0.05, 0.03), (0.045, 0.035), (0.001, 0.035)], 24 if fine else 10, (0.39, -0.3, z + 0.1), (0, -1, 0)), (0.55, 0.53, 0.47), 'plain', 0.001)


make('pump', build)
