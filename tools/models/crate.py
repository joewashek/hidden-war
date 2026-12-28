"""A wooden crate. A general prop."""
import os
import sys

sys.path.append(os.path.dirname(__file__))
from prop import box, make

W, D, H = 0.42, 0.29, 0.52  # half width, half depth, height


def build(fine, add):
    def boards(count, side):
        for i in range(count):
            z = (0.03 + i * (H - 0.04) / count, 0.03 + (i + 1) * (H - 0.04) / count - 0.006)
            tone = 0.24 + 0.07 * ((i * 7 + side * 3) % 5) / 5
            yield z, (tone, tone * 0.78, tone * 0.55)

    if not fine:
        add('crate', box((-W, W), (-D, D), (0.03, H)), (0, 0, 0))
    else:
        for side, sign in enumerate((-1, 1)):
            for z, tint in boards(4, side):
                add('crate', box((-W, W), sorted((sign * D, sign * (D - 0.02))), z), tint, 'wood-x')
            for z, tint in boards(4, side + 2):
                add('crate', box(sorted((sign * W, sign * (W - 0.02))), (-D + 0.02, D - 0.02), z), tint, 'wood-x')
        for i in range(5):
            y = -D + i * 2 * D / 5
            add('crate', box((-W, W), (y + 0.003, y + 2 * D / 5 - 0.003), (H - 0.016, H)), (0.27, 0.21, 0.15), 'wood-x')
    # Battens, and feet
    for x in (-W + 0.045, W - 0.045):
        for sign in (-1, 1):
            add('crate', box((x - 0.04, x + 0.04), sorted((sign * D, sign * (D + 0.02))), (0, H)), (0.22, 0.17, 0.12), 'wood')
        add('crate', box((x - 0.04, x + 0.04), (-D - 0.02, D + 0.02), (H, H + 0.018)), (0.24, 0.19, 0.135), 'wood')
        add('crate', box((x - 0.04, x + 0.04), (-D, D), (0, 0.03)), (0.2, 0.15, 0.11), 'wood')
        if fine:
            from prop import round_
            for sign in (-1, 1):
                for z in (0.08, 0.2, 0.32, 0.44):
                    add('crate', round_([(0.006, 0), (0.006, 0.003)], 8, (x, sign * (D + 0.02), z), (0, sign, 0)), (0.06, 0.05, 0.045), 'plain', 0)


make('crate', build)
