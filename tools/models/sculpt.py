"""Sculpting with soft volumes, for shapes too organic to build from faces.

A Clay holds the distance to a surface at every point of a grid. Shapes are added or
carved with a softness: how far, in the same units, they melt into what is there.
Everything is mirrored in x. Units are centimetres; +x is the model's left, +f is
forward (-Y in Blender) and +z is up.
"""
import numpy as np
import openvdb


class Clay:
    def __init__(self, low, high, step):
        self.low, self.step = np.array(low, np.float32), step
        counts = np.ceil((np.array(high) - self.low) / step).astype(int) + 1
        x, f, z = (self.low[i] + step * np.arange(counts[i], dtype=np.float32) for i in range(3))
        self.p = [np.abs(x)[:, None, None], f[None, :, None], z[None, None, :]]
        self.d = np.full(counts, 1e3, np.float32)

    def add(self, shape, soft=0.0):
        self.d = blend(self.d, shape(*self.p), soft)

    def carve(self, shape, soft=0.0):
        self.d = -blend(-self.d, shape(*self.p), soft)

    def sample(self, points):
        """Distance to the surface at (x, f, z) points, and the direction straight out of it."""
        def read(p):
            q = np.clip((p - self.low) / self.step, 0, np.array(self.d.shape) - 1.001)
            i = q.astype(int)
            t = q - i
            total = 0
            for corner in np.ndindex(2, 2, 2):
                weight = np.prod(np.where(corner, t, 1 - t), axis=1)
                total = total + weight * self.d[tuple((i + corner).T)]
            return total
        points = np.asarray(points, float)
        slope = np.stack([read(points + step) - read(points - step) for step in np.eye(3) * self.step], 1)
        return read(points), slope / np.maximum(np.linalg.norm(slope, axis=1, keepdims=True), 1e-6)

    def snap(self, points, height=0.0):
        """Moves points along the slope until they are `height` (one number, or one each) above it."""
        points = np.array(points, float)
        for _ in range(8):
            distance, out = self.sample(points)
            points -= out * (distance - height)[:, None].clip(-2, 2) * 0.8
        return points

    def polygons(self):
        """Vertices (x, f, z) and quads."""
        grid = openvdb.FloatGrid(background=1.0)
        grid.copyFromArray(np.clip(self.d, -1, 1))
        points, quads = grid.convertToQuads(isovalue=0.0)
        return points * self.step + self.low, quads


def blend(a, b, soft):
    if soft <= 0:
        return np.minimum(a, b)
    h = np.maximum(soft - np.abs(a - b), 0) / soft
    return np.minimum(a, b) - h * h * soft / 4


def ball(centre, radii, tilt=(0, 0, 0)):
    """An ellipsoid. `tilt` turns it, in degrees, around the x, f and z axes."""
    cx, cf, cz = centre
    radii = (radii,) * 3 if np.isscalar(radii) else radii
    turn = rotation(tilt)

    def distance(x, f, z):
        q = (x - cx, f - cf, z - cz)
        q = [sum(turn[j][i] * q[j] for j in range(3)) for i in range(3)] if any(tilt) else q
        near = np.sqrt(sum((q[i] / radii[i]) ** 2 for i in range(3)))
        slope = np.sqrt(sum((q[i] / radii[i] ** 2) ** 2 for i in range(3)))
        return (near * (near - 1) / np.maximum(slope, 1e-6)).astype(np.float32)
    return distance


def rod(start, end, r1, r2=None):
    """A bar with round ends, thickness going from r1 to r2."""
    a, b = np.array(start, np.float32), np.array(end, np.float32)
    r2 = r1 if r2 is None else r2
    ab = b - a

    def distance(x, f, z):
        q = (x - a[0], f - a[1], z - a[2])
        t = np.clip(sum(q[i] * ab[i] for i in range(3)) / float(ab @ ab), 0, 1)
        return (np.sqrt(sum((q[i] - ab[i] * t) ** 2 for i in range(3))) - (r1 + (r2 - r1) * t)).astype(np.float32)
    return distance


def rotation(degrees):
    x, f, z = np.radians(degrees)
    rx = np.array([[1, 0, 0], [0, np.cos(x), -np.sin(x)], [0, np.sin(x), np.cos(x)]])
    rf = np.array([[np.cos(f), 0, np.sin(f)], [0, 1, 0], [-np.sin(f), 0, np.cos(f)]])
    rz = np.array([[np.cos(z), -np.sin(z), 0], [np.sin(z), np.cos(z), 0], [0, 0, 1]])
    return rz @ rf @ rx
