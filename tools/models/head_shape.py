"""The shape of the soldier's bare head and neck, in centimetres from between the eyes."""
from sculpt import Clay, ball, rod

EYE = (3.15, 6.75, 0.0)
EYE_RADIUS = 1.2


def head(step=0.14, build=0.0, cheekbones=0.0, jaw=0.0, nose=0.0, brow=0.0):
    """The traits run from -1 to 1, with 0 the average face."""
    clay = Clay((-9.5, -12, -17.5), (9.5, 13, 13), step)
    add, carve = clay.add, clay.carve
    # Skull
    add(ball((0, -0.8, 3.2), (7.4, 9.5, 8.2)))
    add(ball((0, 3.0, 3.4), (6.1, 6.0, 5.2)), 2.0)
    add(ball((0, 2.7, -3.4), (5.6, 5.8, 7.0)), 2.0)
    add(rod((0, -2.2, -6), (0, -3.6, -19), 4.9 + 0.5 * build, 5.5 + 0.6 * build), 2.5)
    add(ball((0, 3.4, -10.6), (3.4, 3.2, 1.7 + 0.8 * build)), 2.0)
    add(rod((4.6, -2.0, -6.5), (1.2, 1.4, -18), 1.0), 1.5)
    add(ball((0, 1.7, -13.4), (0.8, 0.9, 1.3)), 2.0)
    # Cheekbones, jaw, chin
    add(ball((4.2 + 0.55 * cheekbones, 4.9 + 0.35 * cheekbones, -2.7), (2.2, 2.3, 1.8), (0, 0, 25)), 2.2)
    add(rod((5.1, 1.4, -2.5), (4.7 + 0.6 * jaw + 0.3 * build, 0.8, -6.6), 1.2), 2.5)
    add(ball((3.8 + 0.7 * build, 5.0 + 0.3 * build, -5.0 - 0.4 * build), (2.3, 2.5, 2.8)), 2.2)
    add(rod((4.5 + 0.7 * jaw + 0.4 * build, 0.4, -7.2), (1.4 + 0.4 * jaw, 6.6, -9.7 - 0.3 * jaw), 1.3, 1.5), 2.5)
    add(ball((0, 7.2 + 0.45 * jaw, -9.9 - 0.4 * jaw), (2.2 + 0.4 * jaw, 1.7, 1.5)), 1.4)
    carve(ball((6.6, 5.0, -5.8), (1.3, 2.2, 1.7)), 2.0)
    # Brow and eyes
    add(rod((1.3, 7.9, 1.75), (4.5, 6.3, 1.75), 0.75 + 0.3 * brow, 0.6 + 0.25 * brow), 1.2)
    carve(ball((3.2, 9.1, -0.1), (2.0, 1.7, 1.25)), 1.1)
    add(ball(EYE, 1.42), 0.5)
    # Nose
    add(rod((0, 8.1, 0.9), (0, 10.4 + 0.5 * nose, -3.5 - 0.15 * nose), 0.6 + 0.12 * nose, 0.72), 0.9)
    add(ball((0, 8.3, -2.3), (1.25, 1.7, 2.9), (14, 0, 0)), 0.9)
    add(ball((0, 10.5 + 0.5 * nose, -3.9 - 0.2 * nose), (0.85 + 0.12 * nose, 0.85, 0.75)), 0.5)
    add(ball((1.1, 9.4, -4.1), (0.62, 0.95, 0.62)), 0.45)
    carve(ball((0.62, 9.9, -4.75), (0.3, 0.55, 0.4)), 0.2)
    # Mouth
    add(ball((0, 6.4, -6.5), (3.1, 3.0, 2.4)), 1.4)
    carve(rod((2.0, 9.1, -4.7), (3.2, 8.2, -7.0), 0.12), 0.9)
    add(rod((0, 9.35, -6.3), (1.95, 8.35, -6.8), 0.5, 0.25), 0.4)
    add(rod((0, 9.25, -7.45), (1.7, 8.45, -7.1), 0.58, 0.3), 0.4)
    carve(rod((0, 9.95, -6.85), (2.2, 8.75, -6.9), 0.12), 0.25)
    carve(rod((0, 9.95, -5.2), (0, 10.0, -6.0), 0.2), 0.4)
    carve(rod((0, 9.6, -8.5), (1.3, 9.1, -8.5), 0.35), 0.8)
    # Ears: plain and solid, with no gap behind them. The folds inside are only painted.
    add(ball((6.5, -0.4, -2.6), (0.9, 1.1, 1.8)), 1.0)
    add(ball((7.05, -0.9, -1.4), (0.75, 1.7, 2.6), (12, 0, -16)), 0.5)
    carve(ball((8.0, -0.7, -1.0), (0.55, 0.95, 1.7), (12, 0, -16)), 0.5)
    # Eyelids, open
    carve(ball((3.15, 8.4, -0.1), (1.5, 1.6, 0.43), (0, 4, 0)), 0.12)
    carve(ball(EYE, EYE_RADIUS + 0.03))
    return clay
