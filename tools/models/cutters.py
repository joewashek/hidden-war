"""Heavy metal cutters, for chains and fence wire.

Documented: Rønneberg bought heavy metal cutters in Cambridge, and they were used to get in at
Vemork. See docs/missions/vemork.md. No source describes them, so everything here is our choice:
two-handed bolt cutters about 61 cm (24 in) long, with wooden handles.

Modelled closed. To open them, turn the handles apart and the jaws the other way.
"""
import os
import sys

sys.path.append(os.path.dirname(__file__))
import gun
from gun import WOOD, WORN, Gun

GRIP = (0.110, 0.0)  # halfway between the hands
JAW_BOLT, HANDLE_BOLT = (0.548, 0.0135), (0.492, 0.0)
FORGED, GROUND = (0.040, 0.041, 0.043), (0.13, 0.13, 0.128)


def build(fine, materials):
    g = Gun(2 if fine else 1, GRIP, materials, ["body", "handle-top", "handle-bottom", "jaw-top", "jaw-bottom"])

    # Two plates hold the jaws together, one on each side
    for x in (-1, 1):
        g.plate("body", [(0.536, -0.024, 0.008), (0.560, -0.024, 0.008), (0.560, 0.024, 0.008), (0.536, 0.024, 0.008)], 0.0020, 0.0006, FORGED, x=x * 0.0090)
        for z in (-JAW_BOLT[1], JAW_BOLT[1]):
            g.pin("body", x, JAW_BOLT[0], z, 0.0105, [(0.0068, 0), (0.0068, 0.0038), (0.0050, 0.0050)], WORN, sides=6)
        g.pin("body", x, *HANDLE_BOLT, 0.0100, [(0.0078, 0), (0.0078, 0.0040), (0.0060, 0.0052)], WORN, sides=6)

    for up, name in ((1, "top"), (-1, "bottom")):
        def z(*corners):
            return [(s, up * height, radius) for s, height, radius in corners]

        # A wooden handle in a steel socket, and the flat forged end that works the jaw
        def limb(*stations):
            return [(s, max(up * a, up * b), min(up * a, up * b), width) for s, a, b, width in stations]
        g.body(f"handle-{name}", limb((0.000, 0.080, 0.056, 0.024), (0.006, 0.084, 0.053, 0.031), (0.030, 0.084, 0.053, 0.032), (0.110, 0.079, 0.050, 0.030),
                                      (0.220, 0.069, 0.042, 0.027), (0.345, 0.054, 0.029, 0.025)), WOOD, square=2.2)
        g.body(f"handle-{name}", limb((0.318, 0.0590, 0.0300, 0.029), (0.324, 0.0590, 0.0290, 0.031), (0.372, 0.0520, 0.0235, 0.029), (0.392, 0.0470, 0.0225, 0.019), (0.410, 0.0420, 0.0200, 0.014)),
               FORGED, square=2.4, wood=False)
        # The two ends cross at the bolt, so each is half as thick there
        g.plate(f"handle-{name}", z((0.395, 0.0250, 0), (0.440, 0.0085, 0.01), (0.478, -0.0100, 0.006), (0.503, -0.0110, 0.008), (0.506, 0.0110, 0.008), (0.486, 0.0250, 0.006), (0.440, 0.0330, 0.02), (0.395, 0.0440, 0)),
                0.0045, 0.0014, FORGED, x=up * 0.0046)
        if fine:
            g.pin(f"handle-{name}", up, 0.340, up * 0.0415, 0.0140, [(0.0034, 0), (0.0034, 0.0016), (0.0020, 0.0024)], WORN)

        # Jaw: a tail pushed by the handle, and a short thick beak
        g.plate(f"jaw-{name}", z((0.481, 0.0125, 0.004), (0.500, 0.0115, 0.01), (0.530, 0.0030, 0.004), (0.562, 0.0004, 0), (0.610, 0.0004, 0.001), (0.611, 0.0085, 0.004), (0.590, 0.0230, 0.012), (0.556, 0.0290, 0.012), (0.500, 0.0265, 0.01), (0.481, 0.0245, 0.005)),
                0.0066, 0.0016, FORGED)
        g.pin(f"handle-{name}", up, 0.4895, up * 0.0180, 0.0085, [(0.0042, 0), (0.0042, 0.0022), (0.0030, 0.0030)], WORN, sides=6)
        if fine:  # the ground cutting edge
            for x in (-1, 1):
                g.box(f"jaw-{name}", tuple(sorted((x * 0.0040, x * 0.0072))), (0.564, 0.6105), tuple(sorted((up * 0.0002, up * 0.0036))), GROUND)
    return g.parts


at = Gun(1, GRIP, None, []).at
gun.make("cutters", build, {
    "handle-top": at(0, *HANDLE_BOLT), "handle-bottom": at(0, *HANDLE_BOLT),
    "jaw-top": at(0, *JAW_BOLT), "jaw-bottom": at(0, JAW_BOLT[0], -JAW_BOLT[1]),
})
