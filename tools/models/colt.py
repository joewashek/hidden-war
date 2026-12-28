"""Colt .45 pistol, M1911A1.

Two raiders are said to have drawn Colt .45s at Vemork; the exact model is our choice. See
docs/missions/vemork.md. Documented: about 8.6 in long with a 5.03 in barrel
(https://man.fas.org/dod-101/sys/land/m1911a1.htm).
Proportions measured from a photo of an M1911A1 used in Norway
(https://commons.wikimedia.org/wiki/File:Remington_Rand_M1911A1_revers_(6825681426).jpg).
Widths and the left side are estimates.
"""
import math
import os
import sys

from mathutils import Vector

sys.path.append(os.path.dirname(__file__))
import gun
import kit
from gun import BLUED, DARK, WORN, Gun

GRIP = (0.040, -0.066)
STEEL = (0.062, 0.066, 0.068)
BROWN = (0.075, 0.036, 0.022)  # moulded grips


def chequer(g, side):
    """Rows of tiny raised diamonds over most of one grip."""
    top, bottom = ((0.0425, -0.0195), (0.0705, -0.0215)), ((0.0125, -0.1050), (0.0440, -0.1120))
    rows, columns = 200, 72
    points, colors = [], []
    for i in range(rows + 1):
        for k in range(columns + 1):
            v, u = i / rows, k / columns
            s, z = ((top[0][n] * (1 - u) + top[1][n] * u) * (1 - v) + (bottom[0][n] * (1 - u) + bottom[1][n] * u) * v for n in (0, 1))
            bump = min(abs(math.sin(s * 1500 + z * 700)), abs(math.sin(s * 1500 - z * 700))) ** 0.7
            points.append(g.at(side * (0.01562 + 0.0002 * bump), s, z))
            colors.append([part * (0.35 + 0.95 * bump) for part in BROWN])
    faces = []
    for i in range(rows):
        for k in range(columns):
            a = i * (columns + 1) + k
            face = (a, a + 1, a + columns + 2, a + columns + 1)
            faces.append(face if side > 0 else face[::-1])
    g.add("frame", kit.mesh("chequer", points, faces, g.metal), colors)


def build(fine, materials):
    g = Gun(2 if fine else 1, GRIP, materials, ["frame", "slide", "hammer", "trigger", "magazine"])
    at = g.at

    # Frame: under the slide, down the grip with its arched back, and the tail over the hand
    g.plate("frame", [(0.0240, -0.0100, 0), (0.1725, -0.0100, 0.001), (0.1725, -0.0235, 0.004), (0.1230, -0.0240, 0.003), (0.0900, -0.0245, 0.004), (0.0845, -0.0310, 0.006), (0.0830, -0.0480, 0.006),
                      (0.0690, -0.0560, 0.010), (0.0565, -0.1160, 0.001), (0.0040, -0.1130, 0.003), (-0.0010, -0.1080, 0.004), (0.0015, -0.0960, 0.02), (0.0157, -0.0635, 0.02), (0.0262, -0.0475, 0.012),
                      (0.0220, -0.0345, 0.008), (0.0140, -0.0290, 0.006), (0.0005, -0.0275, 0.002), (0.0010, -0.0230, 0.002), (0.0130, -0.0200, 0.01), (0.0240, -0.0130, 0.004)],
            0.0098, 0.0022, STEEL)
    guard = [(0.0780, -0.0520), (0.0940, -0.0530), (0.1070, -0.0520), (0.1150, -0.0470), (0.1192, -0.0390), (0.1206, -0.0300), (0.1215, -0.0220)]
    g.band("frame", guard, 0.0095, 0.0028, STEEL)
    panel = [(0.0415, -0.0170), (0.0590, -0.0155), (0.0735, -0.0205), (0.0450, -0.1145), (0.0100, -0.1070)]
    for x in (-1, 1):
        g.plate("frame", [(*spot, 0.003) for spot in panel], 0.0034, 0.0022, BROWN, x=x * 0.0122)
        if fine:
            chequer(g, x)
            for s, z in ((0.0555, -0.0275), (0.0280, -0.1020)):
                g.pin("frame", x, s, z, 0.0150, [(0.0040, 0), (0.0040, 0.0007)], BROWN)
                g.pin("frame", x, s, z, 0.0150, [(0.0027, 0), (0.0027, 0.0011), (0.0020, 0.0013)], WORN)
    # On his left: safety, slide stop and the magazine button
    g.plate("frame", [(0.0260, -0.0105, 0.001), (0.0480, -0.0105, 0.001), (0.0480, -0.0145, 0.001), (0.0300, -0.0190, 0.002)], 0.0014, 0.0005, STEEL, x=0.0112)
    g.plate("frame", [(0.0800, -0.0115, 0.001), (0.1100, -0.0115, 0.001), (0.1100, -0.0185, 0.003), (0.0960, -0.0175, 0.001), (0.0800, -0.0155, 0.001)], 0.0012, 0.0004, STEEL, x=0.0110)
    g.pin("frame", -1, 0.1055, -0.0160, 0.0095, [(0.0026, 0), (0.0026, 0.0014), (0.0018, 0.0020)], STEEL)
    for x in (-1, 1):
        g.pin("frame", x, 0.0767, -0.0450, 0.0095, [(0.0036, 0), (0.0036, 0.0024), (0.0030, 0.0028)], STEEL)

    # Slide, with the end of the barrel in it and the sights on top
    g.plate("slide", [(0.0240, -0.0103, 0.001), (0.2130, -0.0103, 0.001), (0.2130, 0.0060, 0.003), (0.2130, 0.0128, 0.003), (0.0240, 0.0128, 0.002)], 0.0117, 0.0045, STEEL)
    # Under the muzzle the slide reaches down in front of the frame, around the spring
    g.plate("slide", [(0.1732, -0.0070, 0), (0.2130, -0.0070, 0), (0.2130, -0.0225, 0.003), (0.1732, -0.0232, 0.001)], 0.0096, 0.0030, STEEL)
    g.bar("slide", [(0.0086, 0.210), (0.0086, 0.2145), (0.0074, 0.2150)], STEEL)
    g.bar("slide", [(0.0073, 0.212), (0.0073, 0.2170), (0.0066, 0.2178)], WORN)
    g.bar("slide", [(0.0057, 0.215), (0.0057, 0.2181)], DARK)
    g.bar("slide", [(0.0052, 0.205), (0.0052, 0.2140), (0.0044, 0.2148)], STEEL, height=-0.0162, sides=8)
    g.plate("slide", [(0.0310, 0.0120, 0), (0.0420, 0.0120, 0), (0.0410, 0.0172, 0.0006), (0.0325, 0.0172, 0.0006)], 0.0068, 0.0004, BLUED)
    g.plate("slide", [(0.1980, 0.0120, 0), (0.2080, 0.0120, 0), (0.2020, 0.0168, 0.0006), (0.1990, 0.0168, 0.0006)], 0.0011, 0.0002, BLUED)
    if fine:
        for x in (-1, 1):  # grooves to grip when pulling it back
            for k in range(14):
                s = 0.0410 + k * 0.0023
                g.box("slide", tuple(sorted((x * 0.0108, x * 0.0119))), (s, s + 0.0010), (-0.0085, 0.0085), DARK)
        g.box("slide", (-0.0119, -0.0010), (0.0937, 0.1223), (0.0040, 0.0131), DARK)  # opening for spent cases
        g.box("slide", (-0.0121, -0.0024), (0.0955, 0.1207), (0.0055, 0.0133), WORN)
        g.box("slide", (-0.0016, 0.0016), (0.0300, 0.0330), (0.0150, 0.0174), DARK)

    g.plate("hammer", [(0.0170, -0.0120, 0.001), (0.0250, -0.0120, 0.001), (0.0245, 0.0060, 0.001), (0.0190, 0.0085, 0.002), (0.0110, 0.0088, 0.0015), (0.0112, 0.0062, 0.001), (0.0172, 0.0030, 0.003)],
            0.0036, 0.0008, BLUED)
    g.plate("trigger", [(0.0860, -0.0250, 0), (0.0945, -0.0250, 0.001), (0.0905, -0.0340, 0.01), (0.0950, -0.0480, 0.001), (0.0910, -0.0480, 0.001), (0.0840, -0.0440, 0.004)],
            0.0032, 0.0008, STEEL)
    # The magazine is inside the grip, so only its foot shows until it is taken out
    g.plate("magazine", [(0.0370, -0.0300, 0), (0.0700, -0.0300, 0), (0.0470, -0.1150, 0), (0.0140, -0.1140, 0)], 0.0065, 0.0012, STEEL)
    g.plate("magazine", [(0.0070, -0.1125, 0.001), (0.0580, -0.1155, 0.001), (0.0580, -0.1185, 0.001), (0.0070, -0.1160, 0.001)], 0.0088, 0.0006, STEEL)
    return g.parts


at = Gun(1, GRIP, None, []).at
gun.make("colt", build, {"slide": at(0, 0.024, 0), "hammer": at(0, 0.021, -0.011), "trigger": at(0, 0.090, -0.027), "magazine": at(0, 0.0305, -0.114)}, reach=0.003)
