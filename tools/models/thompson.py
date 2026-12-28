"""Thompson submachine gun, M1928A1, with a horizontal foregrip and a 20-round magazine.

Sources name Thompsons on the Vemork raid but not the model, so the M1928A1 is our choice.
See docs/missions/vemork.md. Documented: 10.5 in barrel with cooling fins, Cutts compensator at
the muzzle, cocking knob on top (https://en.wikipedia.org/wiki/Thompson_submachine_gun).
Proportions measured from a photo of a museum's M1928A1, serial number 536042
(https://commons.wikimedia.org/wiki/File:Machine_gun_(AM_775519).jpg). Its barrel looks smooth: we
kept the fins, because they make the gun easier to recognise. Widths are estimates.
"""
import math
import os
import sys

from mathutils import Vector

sys.path.append(os.path.dirname(__file__))
import gun
import kit
from gun import BLUED, DARK, WOOD, WORN, Gun

GRIP = (0.352, -0.092)
MUZZLE, FINS = 0.857, (0.550, 0.690)
STOCK = [(0.000, -0.070, -0.170, 0.036), (0.008, -0.066, -0.175, 0.043), (0.065, -0.055, -0.157, 0.045), (0.114, -0.044, -0.119, 0.044), (0.174, -0.032, -0.087, 0.042),
         (0.196, -0.027, -0.080, 0.041), (0.212, -0.034, -0.076, 0.039), (0.247, -0.034, -0.070, 0.037), (0.290, -0.035, -0.062, 0.034), (0.302, -0.037, -0.055, 0.030)]


def build(fine, materials):
    g = Gun(2 if fine else 1, GRIP, materials, ["body", "trigger", "magazine", "cocking-knob"])
    at = g.at

    g.body("body", STOCK, WOOD)
    g.body("body", [(-0.002, -0.070, -0.170, 0.037), (0.003, -0.069, -0.172, 0.041)], BLUED, wood=False, steps=4)
    # Receiver, the narrower block that holds the barrel, and the frame under it
    g.plate("body", [(0.213, -0.033, 0.001), (0.508, -0.033, 0.001), (0.508, 0.013, 0.002), (0.213, 0.013, 0.004)], 0.0165, 0.002, BLUED)
    g.plate("body", [(0.500, -0.026, 0), (0.547, -0.026, 0.002), (0.547, 0.012, 0.003), (0.500, 0.012, 0)], 0.0145, 0.003, BLUED)
    g.plate("body", [(0.296, -0.030, 0), (0.500, -0.030, 0), (0.500, -0.042, 0.002), (0.494, -0.046, 0.002), (0.448, -0.046, 0.002), (0.350, -0.046, 0.006), (0.325, -0.040, 0.01), (0.296, -0.036, 0)],
            0.0150, 0.0015, BLUED)
    # The grip curves forwards, with grooves for the fingers
    g.plate("body", [(0.350, -0.042, 0), (0.402, -0.042, 0), (0.401, -0.052, 0.004), (0.391, -0.074, 0.01), (0.3835, -0.081, 0.004), (0.3800, -0.090, 0.006), (0.3735, -0.099, 0.004), (0.3725, -0.110, 0.006),
                     (0.3660, -0.120, 0.004), (0.3670, -0.138, 0.008), (0.3560, -0.147, 0.006), (0.3290, -0.136, 0.018), (0.3135, -0.113, 0.022), (0.3190, -0.091, 0.022), (0.3390, -0.067, 0.03)],
            0.0165, 0.007, WOOD, wood=True)
    guard = [(0.402, -0.045), (0.401, -0.060), (0.406, -0.072), (0.417, -0.079), (0.433, -0.080), (0.446, -0.076), (0.453, -0.066), (0.454, -0.045)]
    g.band("body", guard, 0.012, 0.0026, BLUED)

    # Barrel: fins, plain part, compensator
    if fine:
        fins = [(0.0128, 0.540), (0.0128, FINS[0])]
        count = 27
        pitch = (FINS[1] - FINS[0]) / count
        for k in range(count):
            s = FINS[0] + k * pitch
            wide = 0.0128 - 0.0018 * k / count
            fins += [(0.0092, s), (0.0092, s + pitch * 0.5), (wide, s + pitch * 0.55), (wide, s + pitch * 0.98)]
        g.bar("body", fins + [(0.0088, FINS[1]), (0.0080, 0.792)], BLUED)
    else:
        g.bar("body", [(0.0128, 0.540), (0.0128, FINS[0]), (0.0110, FINS[1]), (0.0088, FINS[1] + 0.001), (0.0080, 0.792)], BLUED)
    g.bar("body", [(0.0095, 0.785), (0.0125, 0.788), (0.0125, MUZZLE - 0.004), (0.0098, MUZZLE)], BLUED)
    g.bar("body", [(0.0062, MUZZLE - 0.002), (0.0062, MUZZLE + 0.0004)], DARK)
    if fine:  # the slots that let gas out upwards
        for k in range(4):
            s = 0.811 + k * 0.0085
            g.box("body", (-0.0080, 0.0080), (s, s + 0.0038), (0.0088, 0.0126), DARK)
    g.plate("body", [(0.788, 0.010, 0), (0.803, 0.010, 0), (0.801, 0.024, 0.002), (0.791, 0.024, 0.002)], 0.0022, 0.0005, BLUED)

    # Foregrip
    g.body("body", [(0.546, -0.007, -0.040, 0.037), (0.549, -0.006, -0.042, 0.040), (0.640, -0.006, -0.041, 0.041), (0.752, -0.006, -0.038, 0.038), (0.762, -0.008, -0.036, 0.034)], WOOD, square=3.2)
    # Loops for a sling
    for s, z, wide in ((0.719, -0.038, 0.010), (0.072, -0.150, 0.012)):
        loop = [at(0.011 * math.cos(a), s, z - wide * math.sin(a)) for a in (math.pi * k / (16 if fine else 4) for k in range((16 if fine else 4) + 1))]
        g.add("body", kit.tube("loop", loop, 0.0015, 10 if fine else 4, g.metal), BLUED)

    # Rear sight: a low base with an upright leaf at the back
    g.box("body", (-0.0090, 0.0090), (0.226, 0.292), (0.011, 0.0160), BLUED, 0.001)
    g.plate("body", [(0.2275, 0.014, 0), (0.2305, 0.014, 0), (0.2305, 0.029, 0.0005), (0.2275, 0.029, 0.0005)], 0.0075, 0.0004, BLUED)
    if fine:
        g.bar("body", [(0.0015, 0.2270), (0.0015, 0.2310)], DARK, height=0.0235)
        # Slot for the cocking knob, opening for spent cases, and the line between receiver and frame
        g.box("body", (-0.0042, 0.0042), (0.330, 0.490), (0.011, 0.0134), DARK)
        g.box("body", (-0.0169, -0.012), (0.432, 0.496), (-0.006, 0.0095), DARK, 0.001)
        g.box("body", (-0.0168, 0.0168), (0.302, 0.500), (-0.0338, -0.0328), DARK)
        for s, z in ((0.318, -0.0365), (0.470, -0.0385)):
            g.pin("body", -1, s, z, 0.0145, [(0.003, 0), (0.003, 0.001)], WORN)

    # Levers on his left: safety, single or automatic fire, and the magazine catch
    for s, tip in ((0.372, (0.354, -0.041)), (0.400, (0.418, -0.040))):
        g.pin("body", 1, s, -0.0385, 0.0145, [(0.0050, 0), (0.0050, 0.0030)], BLUED)
        g.add("body", kit.strap("lever", [at(0.0165, s, -0.0385), at(0.0165, *tip)], Vector((1, 0, 0)), 0.005, 0.0022, g.metal), BLUED)
    g.add("body", kit.strap("catch", [at(0.0150, 0.446, -0.041), at(0.0150, 0.428, -0.041), at(0.0165, 0.420, -0.046)], Vector((1, 0, 0)), 0.007, 0.0022, g.metal), BLUED)

    curve = [(0.424, -0.044), (0.420, -0.054), (0.421, -0.063), (0.427, -0.071)]
    g.band("trigger", curve, 0.007, 0.0034, BLUED)
    g.plate("magazine", [(0.455, -0.030, 0), (0.493, -0.030, 0), (0.493, -0.149, 0.002), (0.455, -0.149, 0.002)], 0.0112, 0.0022, BLUED)
    g.box("magazine", (-0.0122, 0.0122), (0.4535, 0.4945), (-0.1520, -0.1490), BLUED, 0.0006)
    if fine:  # a pressed rib and a row of holes to count the rounds, along each side
        for x in (-1, 1):
            g.box("magazine", tuple(sorted((x * 0.0105, x * 0.0118))), (0.4600, 0.4630), (-0.142, -0.050), BLUED, 0.0004)
            for k in range(4):
                g.pin("magazine", x, 0.476, -0.068 - k * 0.020, 0.0110, [(0.0016, 0), (0.0016, 0.0004)], DARK)
    # The knob is round, with a notch to look through
    for x in (-1, 1):
        g.pin("cocking-knob", x, 0.443, 0.0195, 0.0026, [(0.0072, 0), (0.0072, 0.0045), (0.0055, 0.0062)], WORN, sides=10)
    g.box("cocking-knob", (-0.0040, 0.0040), (0.437, 0.449), (0.0110, 0.0175), WORN, 0.001)
    return g.parts


at = Gun(1, GRIP, None, []).at
gun.make("thompson", build, {"trigger": at(0, 0.424, -0.044), "magazine": at(0, 0.474, -0.046), "cocking-knob": at(0, 0.443, 0.013)})
